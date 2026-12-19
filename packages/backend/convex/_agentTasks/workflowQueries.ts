import { v, type Infer } from "convex/values";
import type { runModeValidator } from "../validators";
import { internalQuery } from "../_generated/server";
import type { QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { loadWorkSession, type WorkSession } from "../_sessions/record";
import { taskBranchName } from "../_git/branchNames";
import { branchMerged } from "./settle";
import {
  findLivePullRequestOnBranch,
  taskRelatedPrLinks,
} from "../_pullRequests/store";
import { siblingPrValidator } from "../prBody";
import { taskStatusValidator } from "../_validators/enums";
import { loadTaskBaseBranch } from "./resolveBaseBranch";
import {
  buildImplementationPrompt,
  buildConflictResolutionPrompt,
} from "./prompts";
import { resolveMessageTokens } from "../_mentions/resolveMessageTokens";
import type { MentionScope } from "../_mentions/resolveDocMentions";

export async function resolveTextForPrompt(
  ctx: QueryCtx,
  text: string | undefined,
  scope: MentionScope,
): Promise<string | undefined> {
  const trimmed = text?.trim();
  if (!trimmed) return undefined;
  const { resolvedMessage, prefixBlock } = await resolveMessageTokens(
    ctx,
    trimmed,
    scope,
  );
  return prefixBlock ? `${prefixBlock}\n\n${resolvedMessage}` : resolvedMessage;
}

export async function buildTaskRunPrompt(
  ctx: QueryCtx,
  p: {
    session: WorkSession;
    repo: Doc<"githubRepos">;
    mode: Infer<typeof runModeValidator>;
  },
): Promise<string> {
  const { session, repo } = p;
  if (p.mode === "resolve_conflicts") {
    return buildConflictResolutionPrompt(
      await loadTaskBaseBranch(ctx.db, session, repo),
    );
  }
  return buildImplementationPrompt({
    task: {
      title: session.title,
      description: await resolveTextForPrompt(ctx, session.description, {
        repoId: repo._id,
        userId: session.createdBy ?? session.userId,
      }),
      taskNumber: session.numId,
    },
    isQuickTask: session.projectId === undefined,
    rootDirectory: repo.rootDirectory ?? "",
  });
}

export const getTaskPrCreationData = internalQuery({
  args: {
    sessionId: v.id("sessions"),
  },
  returns: v.object({
    repoId: v.id("githubRepos"),
    installationId: v.number(),
    repoOwner: v.string(),
    repoName: v.string(),
    branchName: v.string(),
    baseBranch: v.string(),
    taskTitle: v.string(),
    taskDescription: v.optional(v.string()),
    rootDirectory: v.string(),
    projectId: v.optional(v.id("projects")),
    isQuickTask: v.boolean(),
    taskStatus: taskStatusValidator,
    existingPrUrl: v.union(v.string(), v.null()),
    branchMerged: v.boolean(),
    relatedPrs: v.array(siblingPrValidator),
  }),
  handler: async (ctx, args) => {
    const [task, relatedPrs] = await Promise.all([
      loadWorkSession(ctx.db, args.sessionId),
      taskRelatedPrLinks(ctx.db, args.sessionId),
    ]);
    if (!task) throw new Error("Session not found");

    const repo = await ctx.db.get(task.repoId);
    if (!repo) throw new Error("Repository not found");

    const branchName = taskBranchName(task);
    const [livePr, merged, baseBranch] = await Promise.all([
      findLivePullRequestOnBranch(ctx.db, repo._id, branchName),
      branchMerged(ctx.db, task._id, branchName),
      loadTaskBaseBranch(ctx.db, task, repo),
    ]);

    return {
      repoId: repo._id,
      installationId: repo.installationId,
      repoOwner: repo.owner,
      repoName: repo.name,
      branchName,
      baseBranch,
      taskTitle: task.title,
      taskDescription: task.description,
      rootDirectory: repo.rootDirectory ?? "",
      projectId: task.projectId,
      isQuickTask: task.projectId === undefined,
      taskStatus: task.workStatus,
      existingPrUrl: livePr?.prUrl ?? null,
      branchMerged: merged,
      relatedPrs,
    };
  },
});
