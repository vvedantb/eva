import { v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "../_generated/server";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { getInstallationOctokit } from "../githubAuth";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { buildEvaAutomationUrl } from "../_env/webAppUrl";
import { extractPrNumber } from "../_github/prUrl";
import { AUTOMATION_COMMENT_MARKER } from "../_github/prComments";
import { resolveAutomationDoc } from "./systemAutomations";

const MAX_BODY_CHARS = 60_000;

export async function postRunCommentLater(
  ctx: MutationCtx,
  run: Doc<"automationRuns">,
): Promise<void> {
  if (run.headSha === undefined || run.targetUrl === undefined) return;
  if (run.eventKind === "mentioned") return;
  await ctx.scheduler.runAfter(
    0,
    internal._automations.prComment.postRunComment,
    { runId: run._id },
  );
}

const commentContextValidator = v.object({
  installationId: v.number(),
  owner: v.string(),
  name: v.string(),
  rootDirectory: v.optional(v.string()),
  prNumber: v.number(),
  headSha: v.string(),
  title: v.string(),
  automationNumId: v.optional(v.number()),
  resultSummary: v.string(),
});

export const getCommentContext = internalQuery({
  args: { runId: v.id("automationRuns") },
  returns: v.union(v.null(), commentContextValidator),
  handler: async (ctx, { runId }) => {
    const run = await ctx.db.get(runId);
    if (
      !run ||
      run.status !== "success" ||
      run.commentNodeId !== undefined ||
      run.headSha === undefined ||
      run.targetUrl === undefined ||
      !run.resultSummary?.trim()
    ) {
      return null;
    }
    const prNumber = extractPrNumber(run.targetUrl);
    const stored = await ctx.db.get(run.automationId);
    const repo = await ctx.db.get(run.repoId);
    if (prNumber === null || !stored || !repo) return null;
    const automation = resolveAutomationDoc(stored);
    return {
      installationId: repo.installationId,
      owner: repo.owner,
      name: repo.name,
      rootDirectory: repo.rootDirectory,
      prNumber,
      headSha: run.headSha,
      title: automation.title,
      automationNumId: automation.numId,
      resultSummary: run.resultSummary,
    };
  },
});

/**
 * Saves a run's comment and returns the one it makes outdated: the comment of
 * the run before it, or its own when a newer run commented first.
 */
export const saveComment = internalMutation({
  args: { runId: v.id("automationRuns"), commentNodeId: v.string() },
  returns: v.union(v.null(), v.string()),
  handler: async (ctx, { runId, commentNodeId }) => {
    const run = await ctx.db.get(runId);
    if (!run) return null;
    await ctx.db.patch(runId, { commentNodeId });
    const runs = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("automationRuns")
        .withIndex("by_automation_and_targetUrl", (q) =>
          q
            .eq("automationId", run.automationId)
            .eq("targetUrl", run.targetUrl),
        )
        .order("desc")
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    const commented = runs.filter(
      (other) => other._id === runId || other.commentNodeId !== undefined,
    );
    if (commented[0]?._id !== runId) return commentNodeId;
    return commented[1]?.commentNodeId ?? null;
  },
});

export function runCommentBody(input: {
  title: string;
  headSha: string;
  resultSummary: string;
  detailsUrl: string | undefined;
}): string {
  return [
    AUTOMATION_COMMENT_MARKER,
    `**Eva: ${input.title}** · ${input.headSha.slice(0, 7)}`,
    input.resultSummary.trim().slice(0, MAX_BODY_CHARS),
    input.detailsUrl === undefined ? null : `[Open in Eva](${input.detailsUrl})`,
  ]
    .filter((part) => part !== null)
    .join("\n\n");
}

const MINIMIZE_COMMENT = `mutation($id: ID!) {
  minimizeComment(input: { subjectId: $id, classifier: OUTDATED }) {
    clientMutationId
  }
}`;

export const postRunComment = internalAction({
  args: { runId: v.id("automationRuns") },
  returns: v.null(),
  handler: async (ctx, { runId }): Promise<null> => {
    const context = await ctx.runQuery(
      internal._automations.prComment.getCommentContext,
      { runId },
    );
    if (context === null) return null;
    try {
      const octokit = await getInstallationOctokit(context.installationId);
      const { data } = await octokit.rest.issues.createComment({
        owner: context.owner,
        repo: context.name,
        issue_number: context.prNumber,
        body: runCommentBody({
          title: context.title,
          headSha: context.headSha,
          resultSummary: context.resultSummary,
          detailsUrl:
            context.automationNumId === undefined
              ? undefined
              : buildEvaAutomationUrl(
                  context.owner,
                  context.name,
                  context.automationNumId,
                  "run-history",
                  context.rootDirectory,
                ),
        }),
      });
      const outdated = await ctx.runMutation(
        internal._automations.prComment.saveComment,
        { runId, commentNodeId: data.node_id },
      );
      if (outdated !== null) {
        await octokit.graphql(MINIMIZE_COMMENT, { id: outdated });
      }
    } catch (error) {
      console.error(
        `[automations] could not post PR comment runId=${runId}`,
        error,
      );
    }
    return null;
  },
});
