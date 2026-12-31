import { v, type Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "../_generated/server";
import { internal } from "../_generated/api";
import { isLivePrState } from "@eva/shared";
import { startAgentJob } from "../_agentJobs/slot";
import { resolveChatParent } from "../_chat/chatParent";
import { resolveSandboxRepoId } from "../_githubRepos/helpers";
import { requestAutoMerge } from "../_pullRequests/autoMerge";
import { activePrChat, findPullRequestByUrl } from "../_pullRequests/store";
import { reconcileProviderAccountForModel } from "../_userProviderAccounts/defaults";
import { chatEntityKindValidator } from "../_validators/enums";
import { prReviewFields } from "../_validators/tableFields";
import { aiModelValidator, getAIModelProvider, type AIModel } from "../validators";
import { workflow } from "../workflowManager";

const REQUEST_ROWS = 100;
const REQUEST_CHARS = 6_000;
const REQUESTS_BUDGET = 30_000;

const CLAUDE_REVIEWER: AIModel = "claude:opus";
const CURSOR_REVIEWER: AIModel = "cursor:grok-4.7";

/**
 * The models that may review, best first: another model family than the
 * author's, then the same one. Only Claude and Cursor runs can be held to
 * reading (`readOnly` launches), so no other provider reviews.
 */
export function reviewerModels(authorModel: string | undefined): AIModel[] {
  return getAIModelProvider(authorModel) === "claude"
    ? [CURSOR_REVIEWER, CLAUDE_REVIEWER]
    : [CLAUDE_REVIEWER, CURSOR_REVIEWER];
}

function isRequest(message: Doc<"messages">): boolean {
  const sender = message.systemSender?.kind;
  return (
    message.isSystemAlert !== true &&
    message.isSyntheticTurn !== true &&
    message.orchestratorNotification !== true &&
    sender !== "prCheck" &&
    sender !== "projectUpdate" &&
    message.content.trim().length > 0
  );
}

async function chatRequests(
  ctx: QueryCtx,
  parentId: Doc<"messages">["parentId"],
): Promise<string[]> {
  const newest = await ctx.db
    .query("messages")
    .withIndex("by_parent_and_role", (q) =>
      q.eq("parentId", parentId).eq("role", "user"),
    )
    .order("desc")
    .take(REQUEST_ROWS);
  const requests: string[] = [];
  let used = 0;
  for (const message of newest.filter(isRequest)) {
    const text = message.content.trim().slice(0, REQUEST_CHARS);
    if (used + text.length > REQUESTS_BUDGET) break;
    used += text.length;
    requests.unshift(text);
  }
  return requests;
}

/**
 * Starts Eva's one review of a PR, when its repo has reviews on. A PR that has a
 * review, in any state, gets no other.
 */
export async function startPrReview(
  ctx: MutationCtx,
  pr: Doc<"pullRequests">,
  headSha: string,
): Promise<void> {
  const [repo, existing] = await Promise.all([
    ctx.db.get(pr.repoId),
    ctx.db
      .query("prReviews")
      .withIndex("by_pr_url", (q) => q.eq("prUrl", pr.prUrl))
      .first(),
  ]);
  if (repo?.prReviewEnabled !== true || existing !== null) return;
  const reviewId = await ctx.db.insert("prReviews", {
    repoId: pr.repoId,
    pullRequestId: pr._id,
    prUrl: pr.prUrl,
    headSha,
    state: { kind: "running" },
    createdAt: Date.now(),
  });
  await startAgentJob(ctx, reviewId, () =>
    workflow.start(ctx, internal.prReviewWorkflow.prReviewWorkflow, { reviewId }),
  );
}

const reviewContextValidator = v.object({
  repo: v.object({
    id: v.id("githubRepos"),
    owner: v.string(),
    name: v.string(),
    installationId: v.number(),
  }),
  prNumber: v.number(),
  headBranch: v.string(),
  userId: v.id("users"),
  requests: v.array(v.string()),
  reviewers: v.array(
    v.object({
      model: aiModelValidator,
      providerAccountId: v.optional(v.id("userProviderAccounts")),
    }),
  ),
});

export const getContext = internalQuery({
  args: { reviewId: v.id("prReviews") },
  returns: v.union(reviewContextValidator, v.null()),
  handler: async (ctx, { reviewId }): Promise<Infer<typeof reviewContextValidator> | null> => {
    const review = await ctx.db.get(reviewId);
    const pr = review && (await ctx.db.get(review.pullRequestId));
    if (!pr || pr.headBranch === undefined) return null;
    const [repo, target] = await Promise.all([
      ctx.db.get(pr.repoId),
      activePrChat(ctx, pr.owner),
    ]);
    if (repo === null || target === null) return null;
    const chatId = await resolveChatParent(ctx.db, target.kind, target.id);
    if (chatId === null) return null;
    const mainChatId = ctx.db.normalizeId("sessionChats", chatId);
    const chat = mainChatId && (await ctx.db.get(mainChatId));
    const userId = target.user._id;
    const [sandboxRepoId, requests, reviewers] = await Promise.all([
      resolveSandboxRepoId(ctx.db, repo._id),
      chatRequests(ctx, chatId),
      Promise.all(
        reviewerModels(chat?.lastModel).map(async (model) => ({
          model,
          providerAccountId: await reconcileProviderAccountForModel(
            ctx.db,
            userId,
            model,
            chat?.providerAccountId,
          ),
        })),
      ),
    ]);
    return {
      repo: {
        id: sandboxRepoId,
        owner: repo.owner,
        name: repo.name,
        installationId: repo.installationId,
      },
      prNumber: pr.prNumber,
      headBranch: pr.headBranch,
      userId,
      requests,
      reviewers,
    };
  },
});

const deliveryValidator = v.object({
  clerkUserId: v.string(),
  kind: chatEntityKindValidator,
  id: v.string(),
  prNumber: v.number(),
  prUrl: v.string(),
  headSha: v.string(),
  merged: v.boolean(),
});

/** The chat that gets the findings. Null when it is archived or the PR was closed without a merge. */
export const getDelivery = internalQuery({
  args: { reviewId: v.id("prReviews") },
  returns: v.union(deliveryValidator, v.null()),
  handler: async (ctx, { reviewId }): Promise<Infer<typeof deliveryValidator> | null> => {
    const review = await ctx.db.get(reviewId);
    const pr = review && (await ctx.db.get(review.pullRequestId));
    if (!pr || (!isLivePrState(pr.state) && pr.state !== "merged")) return null;
    const chat = await activePrChat(ctx, pr.owner);
    if (chat?.user.clerkId === undefined) return null;
    return {
      clerkUserId: chat.user.clerkId,
      kind: chat.kind,
      id: chat.id,
      prNumber: pr.prNumber,
      prUrl: pr.prUrl,
      headSha: review.headSha,
      merged: pr.state === "merged",
    };
  },
});

export const finish = internalMutation({
  args: {
    reviewId: v.id("prReviews"),
    state: prReviewFields.state,
    model: v.optional(aiModelValidator),
  },
  returns: v.null(),
  handler: async (ctx, { reviewId, state, model }) => {
    const review = await ctx.db.get(reviewId);
    if (review?.state.kind !== "running") return null;
    await ctx.db.patch(reviewId, {
      state,
      ...(model === undefined ? {} : { model }),
      activeWorkflowId: undefined,
    });
    const pr = await ctx.db.get(review.pullRequestId);
    if (pr !== null) await requestAutoMerge(ctx, pr);
    console.log(
      `[prReview] ${review.prUrl}: ${state.kind}${state.kind === "failed" ? ` (${state.error})` : ""}${state.kind === "reported" ? ` ${state.findings.length} finding(s)` : ""}`,
    );
    return null;
  },
});

const settleReplyValidator = v.union(
  v.object({ ok: v.literal(true) }),
  v.object({ ok: v.literal(false), error: v.string() }),
);

function ownsPr(
  owner: Doc<"pullRequests">["owner"],
  chat: { kind: "session" | "project"; id: string },
): boolean {
  const ownerId: Id<"sessions"> | Id<"projects"> =
    owner.kind === "session" ? owner.sessionId : owner.projectId;
  return owner.kind === chat.kind && ownerId === chat.id;
}

/** The author's count of real and wrong findings, for the PR of its own chat. */
export const settle = internalMutation({
  args: {
    kind: chatEntityKindValidator,
    id: v.string(),
    prUrl: v.string(),
    confirmed: v.number(),
    rejected: v.number(),
  },
  returns: settleReplyValidator,
  handler: async (ctx, args): Promise<Infer<typeof settleReplyValidator>> => {
    const pr = await findPullRequestByUrl(ctx.db, args.prUrl);
    if (pr === null || !ownsPr(pr.owner, args)) {
      return { ok: false, error: "That pull request is not linked to this chat." };
    }
    const review = await ctx.db
      .query("prReviews")
      .withIndex("by_pr_url", (q) => q.eq("prUrl", pr.prUrl))
      .first();
    if (review?.state.kind !== "reported" && review?.state.kind !== "settled") {
      return { ok: false, error: "Eva's review of that pull request has no findings to settle." };
    }
    const { findings } = review.state;
    if (args.confirmed + args.rejected !== findings.length) {
      return {
        ok: false,
        error: `The review has ${findings.length} finding(s); confirmed and rejected must add up to that.`,
      };
    }
    await ctx.db.patch(review._id, {
      state: {
        kind: "settled",
        findings,
        confirmed: args.confirmed,
        rejected: args.rejected,
        at: Date.now(),
      },
    });
    await requestAutoMerge(ctx, pr);
    return { ok: true };
  },
});
