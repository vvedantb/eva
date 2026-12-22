import { handoffPatch } from "./workStatus";
import { reopenProject } from "../_projects/completion";
import { v, type ObjectType } from "convex/values";
import { aiModelValidator, priorityValidator } from "../validators";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  authQuery,
  authMutation,
  getProjectWithAccess,
  getRepoWithAccess,
  hasRepoAccess,
  hasTaskAccess,
  onProjectTasksChanged,
} from "../functions";
import { ensureSubscribed } from "../taskSubscribers";
import {
  workSessionValidator,
  normalizeTaskTags,
  runTraitFields,
} from "./helpers";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { resolveNewTaskBaseBranch } from "../_agentTasks/resolveBaseBranch";
import { newWorkChatSeed } from "./taskChatSeed";
import {
  scheduleTaskExecution,
  startTaskExecution,
  type TaskSubmission,
} from "./execution";
import { handTasksToCoordinator } from "../_projects/scheduler";
import { initialTitle, scheduleGeneratedTitle } from "../_shared/ownerTitle";
import { titleFromPrompt } from "@eva/shared";
import { insertWorkSession } from "../_sessions/work";
import { loadWorkSession, type WorkSession } from "../_sessions/record";
import { ensureMainChat } from "../_sessionChats/helpers";
import { asWorkSessions } from "./workSessions";

async function myLiveDrafts(
  db: QueryCtx["db"],
  repoId: Id<"githubRepos">,
  userId: Id<"users">,
): Promise<WorkSession[]> {
  const rows = await readAllPages((cursor) =>
    pagedReader(db)
      .query("sessions")
      .withIndex("by_repo_workStatus_deleted_creator", (q) =>
        q
          .eq("repoId", repoId)
          .eq("workStatus", "draft")
          .eq("deletedAt", undefined)
          .eq("createdBy", userId),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  return asWorkSessions(rows);
}

export const listDrafts = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(workSessionValidator),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return [];
    const drafts = await myLiveDrafts(ctx.db, args.repoId, ctx.userId);
    return drafts.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  },
});

export const countDrafts = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.number(),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return 0;
    return (await myLiveDrafts(ctx.db, args.repoId, ctx.userId)).length;
  },
});

/** Saves a Draft: a session with status Draft, private to its creator. */
export const saveDraft = authMutation({
  args: {
    id: v.optional(v.id("sessions")),
    repoId: v.id("githubRepos"),
    description: v.optional(v.string()),
    baseBranch: v.optional(v.string()),
    projectId: v.optional(v.id("projects")),
    attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
  },
  returns: v.id("sessions"),
  handler: async (ctx, args) => {
    const repo = await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
    if (args.projectId) {
      await getProjectWithAccess(ctx.db, args.projectId, ctx.userId);
    }

    if (args.id) {
      await getOwnDraft(ctx, args.id);
      await ctx.db.patch(args.id, {
        title: titleFromPrompt(args.description ?? ""),
        description: args.description,
        baseBranch: args.baseBranch,
        attachmentStorageIds: args.attachmentStorageIds,
        updatedAt: Date.now(),
      });
      return args.id;
    }

    const draft = await insertWorkSession(ctx, {
      repo,
      createdBy: ctx.userId,
      title: titleFromPrompt(args.description ?? ""),
      workStatus: "draft",
      description: args.description,
      attachmentStorageIds: args.attachmentStorageIds,
      baseBranch: args.baseBranch,
      projectId: args.projectId,
    });
    if (args.projectId !== undefined) await reopenProject(ctx, args.projectId);
    await ensureSubscribed(ctx, draft._id, ctx.userId);
    return draft._id;
  },
});

export const draftActivationFields = {
  description: v.string(),
  baseBranch: v.optional(v.string()),
  model: v.optional(aiModelValidator),
  providerAccountId: v.optional(
    v.union(v.id("userProviderAccounts"), v.null()),
  ),
  ...runTraitFields,
  tags: v.optional(v.array(v.string())),
  priority: v.optional(priorityValidator),
  attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
};

/** The user's own Draft, for a writer; throws when it is not one. */
export async function getOwnDraft(
  ctx: MutationCtx & { userId: Id<"users"> },
  id: Id<"sessions">,
): Promise<WorkSession> {
  const draft = await loadWorkSession(ctx.db, id);
  if (
    !draft ||
    (draft.createdBy ?? draft.userId) !== ctx.userId ||
    draft.workStatus !== "draft" ||
    !(await hasTaskAccess(ctx.db, draft, ctx.userId))
  )
    throw new Error("Draft not found");
  return draft;
}

/** Files a Draft as Todo work with the New dialog's fields, then runs or schedules it as asked. */
export async function activateDraftTask(
  ctx: MutationCtx & { userId: Id<"users"> },
  draft: WorkSession,
  args: ObjectType<typeof draftActivationFields>,
  submission: TaskSubmission,
): Promise<void> {
  const repo = await ctx.db.get(draft.repoId);
  const approved = draft.projectId !== undefined && submission.kind === "run";
  const { title } = initialTitle(undefined, args.description);
  const tags = normalizeTaskTags(args.tags);

  await ctx.db.patch(draft._id, {
    title,
    description: args.description,
    baseBranch: resolveNewTaskBaseBranch(args.baseBranch, repo),
    workStatus: "todo",
    ...handoffPatch(approved ? "ready" : undefined),
    updatedAt: Date.now(),
    tags,
    priority: args.priority,
    attachmentStorageIds: args.attachmentStorageIds,
  });
  const seed = repo
    ? await newWorkChatSeed(ctx, repo, { ...args, projectId: draft.projectId })
    : undefined;
  if (seed) {
    const chat = await ensureMainChat(ctx, draft, seed);
    await ctx.db.patch(chat._id, seed);
  }
  await scheduleGeneratedTitle(
    ctx,
    { kind: "work", sessionId: draft._id },
    args.description,
    title,
  );
  await ctx.scheduler.runAfter(0, internal.textGen.generateTaskTags, {
    sessionId: draft._id,
    title,
    description: args.description,
    existingTags: tags ?? [],
  });
  if (draft.projectId && approved) {
    await ctx.scheduler.runAfter(
      0,
      internal.buildWorkflow.scheduleReadyTasks,
      { projectId: draft.projectId },
    );
  } else if (draft.projectId) {
    await handTasksToCoordinator(ctx, draft.projectId, [draft._id]);
  }
  if (draft.projectId) {
    await onProjectTasksChanged(ctx, draft.projectId);
  } else if (submission.kind === "run") {
    await startTaskExecution(ctx, draft._id);
  }
  if (submission.kind === "schedule") {
    await scheduleTaskExecution(ctx, draft._id, submission.at);
  }
}

/** Deletes a Draft for good: it never ran, so its session row and its empty chat go with it. */
export async function deleteDraftRow(
  ctx: MutationCtx,
  draftId: Id<"sessions">,
): Promise<void> {
  const [summaries, subscribers, chats, repos] = await Promise.all([
    readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("agentTaskRunSummaries")
        .withIndex("by_session", (q) => q.eq("sessionId", draftId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
    readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("taskSubscribers")
        .withIndex("by_session", (q) => q.eq("sessionId", draftId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
    readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("sessionChats")
        .withIndex("by_session", (q) => q.eq("sessionId", draftId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
    readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("sessionRepos")
        .withIndex("by_session", (q) => q.eq("sessionId", draftId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
  ]);
  for (const row of summaries) await ctx.db.delete(row._id);
  for (const row of subscribers) await ctx.db.delete(row._id);
  for (const row of chats) await ctx.db.delete(row._id);
  for (const row of repos) await ctx.db.delete(row._id);
  await ctx.db.delete(draftId);
}

export const deleteDraft = authMutation({
  args: { id: v.id("sessions") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await getOwnDraft(ctx, args.id);
    await deleteDraftRow(ctx, args.id);
    return null;
  },
});
