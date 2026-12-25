import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { taskBranchName } from "../_git/branchNames";
import { normalizeAIModel } from "../validators";
import { loadTaskBaseBranch } from "./resolveBaseBranch";
import { ensureMainChat, findMainChat } from "../_sessionChats/helpers";
import { queueSystemChatMessage } from "../_sessions/execution";
import { loadWorkSession } from "../_sessions/record";
import { syncPrTitleIfRenamed } from "../_github/prTitleSync";
import { LIST_LIMIT } from "../_shared/readLimits";
import {
  findPullRequestByUrl,
  recordPullRequest,
  type PrState,
} from "../_pullRequests/store";

export async function recordTaskPullRequest(
  ctx: MutationCtx,
  args: {
    sessionId: Id<"sessions">;
    prUrl: string;
    state: PrState;
  },
): Promise<void> {
  const session = await loadWorkSession(ctx.db, args.sessionId);
  if (!session) return;
  const baseBranch = await loadTaskBaseBranch(ctx.db, session);
  await recordPullRequest(ctx, {
    owner: { kind: "session", sessionId: session._id },
    repoId: session.repoId,
    prUrl: args.prUrl,
    state: args.state,
    primary: true,
    origin: "eva",
    headBranch: taskBranchName(session),
    baseBranch,
    title: session.title,
  });
}

function prOpenFollowUp(prUrl: string): string {
  return `PR ${prUrl} is open. If your brief or the coordinator told you to merge after CI, do it now (ready, watch checks, fix, merge). If not, end the turn.`;
}

/**
 * Drops the "PR is open" follow-up still queued behind a running turn once
 * that PR merged or closed: the agent often merges it in the same turn.
 */
export async function dropQueuedPrOpenFollowUp(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  prUrl: string,
): Promise<void> {
  const chat = await findMainChat(ctx.db, sessionId);
  if (!chat) return;
  const queued = await ctx.db
    .query("queuedMessages")
    .withIndex("by_parent_and_order", (q) => q.eq("parentId", chat._id))
    .take(LIST_LIMIT);
  const followUp = prOpenFollowUp(prUrl);
  await Promise.all(
    queued
      .filter((row) => row.systemSender?.kind === "agent" && row.content === followUp)
      .map((row) => ctx.db.delete(row._id)),
  );
}

export const recordManualTaskPr = internalMutation({
  args: {
    sessionId: v.id("sessions"),
    prUrl: v.string(),
    draft: v.boolean(),
    title: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const alreadyTracked =
      (await findPullRequestByUrl(ctx.db, args.prUrl)) !== null;
    await recordTaskPullRequest(ctx, {
      sessionId: args.sessionId,
      prUrl: args.prUrl,
      state: args.draft ? "draft" : "open",
    });
    await syncPrTitleIfRenamed(ctx, { prUrl: args.prUrl, sentTitle: args.title });
    const session = await loadWorkSession(ctx.db, args.sessionId);
    if (alreadyTracked || !session || session.projectId === undefined) return null;
    const chat = await ensureMainChat(ctx, session);
    const repo = await ctx.db.get(session.repoId);
    await queueSystemChatMessage(ctx, {
      context: { session, chat },
      userId: session.createdBy ?? session.userId,
      content: prOpenFollowUp(args.prUrl),
      systemSender: { kind: "agent", name: "Eva" },
      settings: {
        model: normalizeAIModel(chat.lastModel ?? repo?.defaultModel),
        providerAccountId: chat.providerAccountId,
      },
    });
    return null;
  },
});
