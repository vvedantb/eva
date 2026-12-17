import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { taskBranchName } from "../_git/branchNames";
import { normalizeAIModel } from "../validators";
import { loadTaskBaseBranch } from "./resolveBaseBranch";
import { ensureOwnerChat } from "../_sessions/ownedSession";
import { queueSystemChatMessage } from "../_sessions/execution";
import {
  findPullRequestByUrl,
  recordPullRequest,
  taskPrOwner,
  type PrState,
} from "../_pullRequests/store";

/**
 * Links a PR opened for a task to whoever holds the task's PRs
 * (`taskPrOwner`: a quick task's session, a project task itself), as its
 * primary: the PR of the branch Eva works on. When the PR is already tracked its state is kept, and the
 * webhook corrects it within seconds.
 */
export async function recordTaskPullRequest(
  ctx: MutationCtx,
  args: {
    taskId: Id<"agentTasks">;
    prUrl: string;
    state?: PrState;
  },
): Promise<void> {
  const task = await ctx.db.get(args.taskId);
  if (!task || task.repoId === undefined) return;
  const [existing, owner, baseBranch] = await Promise.all([
    findPullRequestByUrl(ctx.db, args.prUrl),
    taskPrOwner(ctx.db, task._id),
    loadTaskBaseBranch(ctx.db, task),
  ]);
  await recordPullRequest(ctx, {
    owner:
      owner.kind === "session"
        ? { kind: "session", sessionId: owner.sessionId }
        : { kind: "task", taskId: task._id },
    repoId: task.repoId,
    prUrl: args.prUrl,
    state: existing?.state ?? args.state ?? "draft",
    primary: true,
    origin: "eva",
    headBranch: taskBranchName(task),
    baseBranch,
    title: task.title,
  });
}

function prOpenFollowUp(prUrl: string): string {
  return `PR ${prUrl} is open. If your brief or the coordinator told you to merge after CI, do it now (ready, watch checks, fix, merge). If not, end the turn.`;
}

/**
 * Links the PR the task chat or the Create PR action opened (`openTaskPr`).
 * For a project task, a PR not tracked before sends one follow-up turn: a
 * tracked PR means Eva already sent it. The PR does not exist while the run's
 * turn runs, so a "merge after CI" brief can only finish in this turn.
 */
export const recordManualTaskPr = internalMutation({
  args: {
    taskId: v.id("agentTasks"),
    prUrl: v.string(),
    draft: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const alreadyTracked =
      (await findPullRequestByUrl(ctx.db, args.prUrl)) !== null;
    await recordTaskPullRequest(ctx, {
      taskId: args.taskId,
      prUrl: args.prUrl,
      state: args.draft ? "draft" : "open",
    });
    const task = await ctx.db.get(args.taskId);
    if (alreadyTracked || task?.projectId === undefined) return null;
    const context = await ensureOwnerChat(ctx, { kind: "task", task });
    const repo = await ctx.db.get(context.session.repoId);
    await queueSystemChatMessage(ctx, {
      context,
      userId: task.createdBy,
      content: prOpenFollowUp(args.prUrl),
      systemSender: { kind: "agent", name: "Eva" },
      settings: {
        model: normalizeAIModel(context.chat.lastModel ?? repo?.defaultModel),
        providerAccountId: context.chat.providerAccountId,
      },
    });
    return null;
  },
});
