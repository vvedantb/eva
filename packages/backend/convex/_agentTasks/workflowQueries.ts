import { v, type Infer } from "convex/values";
import type { runModeValidator } from "../validators";
import { internalQuery } from "../_generated/server";
import type { QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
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
import { listReadableSiblingRepos } from "../_githubRepos/sandboxRead";
import { buildLinkedReposSection } from "../prompts";

/** A task description with its @mention tokens resolved, as the agent reads it. */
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

/**
 * The agent prompt for a task run: the implementation steps, or the
 * merge-conflict steps. Shared by a project task's run (`getTaskData`) and a quick task's
 * task-mode chat turn (`_agentTasks/taskRunTurn.ts`), so both get the same
 * instructions.
 */
export async function buildTaskRunPrompt(
  ctx: QueryCtx,
  p: {
    task: Doc<"agentTasks">;
    repo: Doc<"githubRepos">;
    mode: Infer<typeof runModeValidator>;
    branchName: string;
    projectContext?: { title: string; description?: string };
    linkedRepoRows: ReadonlyArray<Doc<"sessionRepos">>;
  },
): Promise<{ prompt: string; resolvedTaskDescription: string | undefined }> {
  const { task, repo, branchName } = p;
  const rootDirectory = repo.rootDirectory ?? "";
  const resolvedTaskDescription = await resolveTextForPrompt(
    ctx,
    task.description ?? undefined,
    { repoId: repo._id, userId: task.createdBy },
  );
  if (p.mode === "resolve_conflicts") {
    return {
      prompt: buildConflictResolutionPrompt(
        branchName,
        await loadTaskBaseBranch(ctx.db, task, repo),
        rootDirectory,
        repo.owner,
        repo.name,
        repo.systemPrompt,
      ),
      resolvedTaskDescription,
    };
  }
  const readableRepos = await listReadableSiblingRepos(
    ctx.db,
    task.createdBy,
    repo._id,
  );
  const prompt =
    buildImplementationPrompt(
      {
        title: task.title,
        description: resolvedTaskDescription,
        taskNumber: task.taskNumber,
      },
      branchName,
      task.projectId === undefined,
      rootDirectory,
      repo.owner,
      repo.name,
      p.projectContext,
      repo.systemPrompt,
      readableRepos,
      repo.agentMemoryEnabled === true,
    ) +
    buildLinkedReposSection(
      { owner: repo.owner, name: repo.name, branchName },
      p.linkedRepoRows.map((row) => ({
        owner: row.owner,
        name: row.name,
        path: row.path,
        branchName: row.branchName,
        baseBranch: row.baseBranch,
      })),
      task.title.slice(0, 50).replace(/"/g, '\\"'),
    );
  return { prompt, resolvedTaskDescription };
}

/** Fetches everything the manual Create PR action needs in one round-trip:
 * task/repo metadata for the GitHub call and the linked PRs for the body. */
export const getTaskPrCreationData = internalQuery({
  args: {
    taskId: v.id("agentTasks"),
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
      ctx.db.get(args.taskId),
      taskRelatedPrLinks(ctx.db, args.taskId),
    ]);
    if (!task) throw new Error("Task not found");
    if (!task.repoId) throw new Error("Task has no repository");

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
      taskStatus: task.status,
      existingPrUrl: livePr?.prUrl ?? null,
      branchMerged: merged,
      relatedPrs,
    };
  },
});
