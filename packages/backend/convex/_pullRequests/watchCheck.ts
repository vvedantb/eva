"use node";

import { v } from "convex/values";
import { z } from "zod";
import { requiredEnv } from "@vvedantb/server";
import { internalAction } from "../_generated/server";
import { sleep } from "../_shared/async";
import { internal } from "../_generated/api";
import { getInstallationOctokit, GitHubLimitError } from "../githubAuth";
import { fetchFeedback, type RepoRef } from "../_automationEvents/flush";
import type { FeedbackItem } from "../_automationEvents/messages";
import { readBoolean } from "../_jev/answers";
import { evaluateDecision } from "../_jev/client";
import { MAX_QUESTIONS } from "../_jev/schema";
import {
  buildPrWatchMessage,
  evaluatePrWatch,
  PR_WATCH_RETRY_MS,
  PR_WATCH_UNREADABLE_MS,
  type Mergeability,
  type PrWatchEnd,
  type WatchedCheck,
} from "./watchEvaluate";

const PR_WATCH_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      state
      headRefOid
      mergeable
      commits(last: 1) {
        nodes {
          commit {
            statusCheckRollup {
              contexts(first: 100) {
                nodes {
                  __typename
                  ... on CheckRun {
                    name
                    status
                    conclusion
                    detailsUrl
                    isRequired(pullRequestNumber: $number)
                  }
                  ... on StatusContext {
                    context
                    state
                    targetUrl
                    isRequired(pullRequestNumber: $number)
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}`;

const checkNodeSchema = z.union([
  z.object({
    __typename: z.literal("CheckRun"),
    name: z.string(),
    status: z.string(),
    conclusion: z.string().nullable(),
    detailsUrl: z.string().nullable(),
    isRequired: z.boolean().catch(false),
  }),
  z.object({
    __typename: z.literal("StatusContext"),
    context: z.string(),
    state: z.string(),
    targetUrl: z.string().nullable(),
    isRequired: z.boolean().catch(false),
  }),
  z.object({ __typename: z.string() }),
]);

const prWatchResponseSchema = z.object({
  repository: z.object({
    pullRequest: z.object({
      state: z.string(),
      headRefOid: z.string(),
      mergeable: z.string(),
      commits: z.object({
        nodes: z.array(
          z.object({
            commit: z.object({
              statusCheckRollup: z
                .object({
                  contexts: z.object({
                    nodes: z.array(checkNodeSchema.nullable()),
                  }),
                })
                .nullable(),
            }),
          }),
        ),
      }),
    }),
  }),
});

const graphqlPartialAnswerSchema = z.object({
  data: prWatchResponseSchema,
  errors: z.array(
    z.object({
      message: z.string(),
      path: z.array(z.union([z.string(), z.number()])).optional(),
    }),
  ),
});

async function queryPullRequest(ref: RepoRef, prNumber: number) {
  try {
    return prWatchResponseSchema.parse(
      await ref.octokit.graphql(PR_WATCH_QUERY, {
        owner: ref.owner,
        name: ref.repo,
        number: prNumber,
      }),
    ).repository.pullRequest;
  } catch (error) {
    const partial = graphqlPartialAnswerSchema.safeParse(error);
    if (!partial.success) throw error;
    const skipped = partial.data.errors
      .map((item) => `${item.path?.join(".") ?? "?"}: ${item.message}`)
      .join("; ");
    console.warn(
      `[prWatch] partial read of ${ref.owner}/${ref.repo}#${prNumber}, skipped ${skipped}`,
    );
    return partial.data.data.repository.pullRequest;
  }
}

const FAILED_CONCLUSIONS = new Set([
  "FAILURE",
  "TIMED_OUT",
  "ACTION_REQUIRED",
  "STARTUP_FAILURE",
]);

function toCheck(
  node: z.infer<typeof checkNodeSchema>,
): WatchedCheck | null {
  if ("name" in node) {
    const done =
      node.status === "COMPLETED" && node.conclusion !== "CANCELLED";
    const failed = done && FAILED_CONCLUSIONS.has(node.conclusion ?? "");
    return {
      name: node.name,
      state: !done ? "pending" : failed ? "failed" : "passed",
      conclusion: node.conclusion?.toLowerCase() ?? null,
      required: node.isRequired,
      url: node.detailsUrl,
    };
  }
  if ("context" in node) {
    const failed = node.state === "FAILURE" || node.state === "ERROR";
    return {
      name: node.context,
      state:
        node.state === "SUCCESS" ? "passed" : failed ? "failed" : "pending",
      conclusion: failed ? node.state.toLowerCase() : null,
      required: node.isRequired,
      url: node.targetUrl,
    };
  }
  return null;
}

function toMergeability(value: string): Mergeability {
  if (value === "CONFLICTING") return "conflicting";
  if (value === "MERGEABLE") return "mergeable";
  return "unknown";
}

const WAKE_THRESHOLD = 0.3;
const MAX_JUDGED_BODY_CHARS = 4_000;

async function remarksForAgent(
  remarks: ReadonlyArray<FeedbackItem>,
): Promise<FeedbackItem[]> {
  const judged = remarks
    .map((remark, index) => ({ remark, id: `r${index}` }))
    .filter(({ remark }) => remark.bot)
    .slice(0, MAX_QUESTIONS);
  if (judged.length === 0) return [...remarks];
  const outcome = await evaluateDecision(
    {
      state: Object.fromEntries(
        judged.map(({ remark, id }) => [
          id,
          {
            author: remark.author,
            file: remark.path,
            body: remark.body.slice(0, MAX_JUDGED_BODY_CHARS),
          },
        ]),
      ),
      questions: Object.fromEntries(
        judged.map(({ id }) => [
          id,
          {
            type: "boolean" as const,
            instructions: `Does PR comment ${id} need the PR author to act?`,
            criteria: {
              true: "It asks for a code or description change, reports a bug, a failing check or a risk to fix before merge, or asks a question the author must answer.",
              false: "It only links a ticket, summarises a review or check run, approves, or finds nothing new to fix.",
            },
          },
        ]),
      ),
    },
    { tag: "eva-pr-watch-wake" },
  );
  if (!outcome.ok) {
    console.warn(`[prWatch] Jev could not judge remarks: ${outcome.error}`);
    return [...remarks];
  }
  return remarks.filter((remark, index) => {
    if (!remark.bot) return true;
    const needsAgent = readBoolean(outcome, `r${index}`);
    return needsAgent === null || needsAgent >= WAKE_THRESHOLD;
  });
}

const MERGEABLE_READS = 3;
const MERGEABLE_WAIT_MS = 5_000;

export async function readPullRequest(ref: RepoRef, prNumber: number) {
  const read = () => queryPullRequest(ref, prNumber);
  let pr = await read();
  for (
    let reads = 1;
    reads < MERGEABLE_READS && pr.state === "OPEN" && pr.mergeable === "UNKNOWN";
    reads++
  ) {
    await sleep(MERGEABLE_WAIT_MS);
    pr = await read();
  }
  const nodes =
    pr.commits.nodes[0]?.commit.statusCheckRollup?.contexts.nodes ?? [];
  return {
    open: pr.state === "OPEN",
    headSha: pr.headRefOid,
    mergeability: toMergeability(pr.mergeable),
    checks: nodes.flatMap((node) => (node === null ? [] : (toCheck(node) ?? []))),
  };
}

export const check = internalAction({
  args: { pullRequestId: v.id("pullRequests"), checkAt: v.number() },
  returns: v.null(),
  handler: async (ctx, { pullRequestId, checkAt }) => {
    const claimed = await ctx.runMutation(
      internal._pullRequests.watch.claimCheck,
      { pullRequestId, checkAt },
    );
    if (claimed === null) return null;
    const { watch, target } = claimed;
    const record = async (
      next: typeof watch | null,
      options: { retryInMs?: number; ended?: PrWatchEnd } = {},
    ): Promise<void> => {
      await ctx.runMutation(internal._pullRequests.watch.recordCheck, {
        pullRequestId,
        claimed: watch,
        next,
        ...options,
      });
    };

    try {
      const ref: RepoRef = {
        octokit: await getInstallationOctokit(claimed.installationId),
        owner: claimed.owner,
        repo: claimed.name,
      };
      const pr = await readPullRequest(ref, claimed.prNumber);
      if (!pr.open) {
        await record(null);
        return null;
      }
      const feedback = await fetchFeedback(
        ref,
        claimed.prNumber,
        watch.remarksThrough,
        { selfLogin: `${requiredEnv("GITHUB_APP_SLUG")}[bot]` },
      );
      const report = evaluatePrWatch(watch, {
        headSha: pr.headSha,
        checks: pr.checks,
        mergeability: pr.mergeability,
        remarks: await remarksForAgent(feedback.items),
        remarksNewestAt: feedback.newestAt,
      });
      if (report.changes.length > 0) {
        await ctx.runAction(internal.mcp.nodeActions.orchestratorSendMessage, {
          clerkUserId: target.clerkUserId,
          kind: target.kind,
          id: target.id,
          message: buildPrWatchMessage({
            prNumber: claimed.prNumber,
            prUrl: claimed.prUrl,
            baseBranch: claimed.baseBranch,
            headSha: pr.headSha,
            report,
            ownFolder: target.ownFolder,
          }),
          sentViaOrchestrator: true,
          systemSender: { kind: "prCheck" },
        });
      }
      await record(
        report.next,
        report.ended === null ? {} : { ended: report.ended },
      );
    } catch (error) {
      console.error(
        `[prWatch] check failed for ${claimed.prUrl}:`,
        error instanceof Error ? error.message : error,
      );
      if (error instanceof GitHubLimitError) {
        await record(
          { ...watch, unreadableSince: undefined },
          { retryInMs: Math.max(error.resetsInMs, PR_WATCH_RETRY_MS) },
        );
        return null;
      }
      const now = Date.now();
      const since = watch.unreadableSince ?? now;
      if (now - since >= PR_WATCH_UNREADABLE_MS) {
        await record(null, { ended: "unreadable" });
      } else {
        await record(
          { ...watch, unreadableSince: since },
          { retryInMs: PR_WATCH_RETRY_MS },
        );
      }
    }
    return null;
  },
});
