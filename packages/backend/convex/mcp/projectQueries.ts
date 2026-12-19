import { v, type Infer } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import type { DatabaseReader } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import {
  assertTaskNotArchived,
  getProjectWithAccess,
  normalizeIdOrThrow,
  taskRunPending,
} from "../functions";
import { sessionOwner } from "../_sessions/owner";
import { loadSessionChat } from "../_sessionChats/helpers";
import { isEntityArchived } from "../numId";
import { listProjectTasks } from "../_projects/scheduler";
import { loadProjectTaskRows } from "../_projects/taskTable";
import { projectTaskRowValidator } from "../_validators/projectTasks";
import { upsertProjectSummary } from "../_projects/summary";
import { chatTurnOrQueuePending } from "../_agentTasks/settle";
import { listOwnerPullRequests } from "../_pullRequests/store";
import {
  openChatEntityIdsFor,
  taskIsExecuting,
} from "../_chat/turnProjection";

const callerOwnerValidator = v.union(
  v.object({ kind: v.literal("project"), projectId: v.string() }),
  v.object({ kind: v.literal("ave"), threadId: v.string() }),
  v.object({
    kind: v.literal("task"),
    taskId: v.string(),
    projectId: v.optional(v.string()),
  }),
);

type CallerOwner = Infer<typeof callerOwnerValidator>;

async function taskOwner(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
): Promise<CallerOwner | null> {
  const task = await db.get(taskId);
  if (!task) return null;
  return {
    kind: "task",
    taskId: String(task._id),
    ...(task.projectId !== undefined
      ? { projectId: String(task.projectId) }
      : {}),
  };
}

export const resolveCallerOwner = internalQuery({
  args: {
    entityId: v.optional(v.string()),
    chatId: v.optional(v.string()),
  },
  returns: v.union(callerOwnerValidator, v.null()),
  handler: async (ctx, args): Promise<CallerOwner | null> => {
    const chatId = args.chatId
      ? ctx.db.normalizeId("sessionChats", args.chatId)
      : null;
    if (chatId) {
      const context = await loadSessionChat(ctx.db, chatId);
      if (!context) return null;
      return await sessionCallerOwner(ctx.db, context.session);
    }
    if (args.entityId === undefined) return null;
    const sessionId = ctx.db.normalizeId("sessions", args.entityId);
    const session = sessionId ? await ctx.db.get(sessionId) : null;
    return session ? await sessionCallerOwner(ctx.db, session) : null;
  },
});

async function sessionCallerOwner(
  db: DatabaseReader,
  session: Doc<"sessions">,
): Promise<CallerOwner | null> {
  const owner = sessionOwner(session);
  switch (owner.kind) {
    case "project":
      return { kind: "project", projectId: String(owner.projectId) };
    case "task":
      return await taskOwner(db, owner.taskId);
    case "ave": {
      const thread = await db.get(owner.threadId);
      return thread && thread.archivedAt === undefined
        ? { kind: "ave", threadId: String(owner.threadId) }
        : null;
    }
    default:
      return null;
  }
}

export const projectNumId = internalQuery({
  args: { projectId: v.string() },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, args) => {
    const projectId = ctx.db.normalizeId("projects", args.projectId);
    const project = projectId ? await ctx.db.get(projectId) : null;
    return project?.numId ?? null;
  },
});

export const projectTaskTable = internalQuery({
  args: { projectId: v.string(), userId: v.string() },
  returns: v.array(projectTaskRowValidator),
  handler: async (ctx, args) => {
    const userId = normalizeIdOrThrow(ctx.db, "users", args.userId, "User");
    const project = await getProjectWithAccess(
      ctx.db,
      normalizeIdOrThrow(ctx.db, "projects", args.projectId, "Project"),
      userId,
    );
    return await loadProjectTaskRows(ctx.db, project, userId);
  },
});

export const projectTaskByNumber = internalQuery({
  args: { projectId: v.string(), taskNumber: v.number() },
  returns: v.union(v.id("agentTasks"), v.null()),
  handler: async (ctx, args) => {
    const projectId = ctx.db.normalizeId("projects", args.projectId);
    if (!projectId) return null;
    const task = (await listProjectTasks(ctx.db, projectId)).find(
      (row) => row.taskNumber === args.taskNumber,
    );
    return task?._id ?? null;
  },
});

export const projectNumber = internalQuery({
  args: { projectId: v.string() },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, args) => {
    const projectId = ctx.db.normalizeId("projects", args.projectId);
    const project = projectId ? await ctx.db.get(projectId) : null;
    return project?.numId ?? null;
  },
});

export const taskProjectId = internalQuery({
  args: { taskId: v.string() },
  returns: v.union(v.id("projects"), v.null()),
  handler: async (ctx, args) => {
    const taskId = ctx.db.normalizeId("agentTasks", args.taskId);
    const task = taskId ? await ctx.db.get(taskId) : null;
    return task?.projectId ?? null;
  },
});

export const rowSourceScope = internalQuery({
  args: {
    table: v.union(v.literal("docs"), v.literal("artifacts")),
    id: v.string(),
  },
  returns: v.object({
    projectId: v.optional(v.id("projects")),
    taskId: v.optional(v.id("agentTasks")),
  }),
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId(args.table, args.id);
    const row = id ? await ctx.db.get(id) : null;
    if (!row) return {};
    const taskId = row.sourceTaskId;
    const task = taskId ? await ctx.db.get(taskId) : null;
    const projectId = row.sourceProjectId ?? task?.projectId;
    return {
      ...(projectId !== undefined ? { projectId } : {}),
      ...(taskId !== undefined ? { taskId } : {}),
    };
  },
});

async function projectTask(
  db: DatabaseReader,
  projectId: string,
  taskId: string,
): Promise<Doc<"agentTasks">> {
  const task = await db.get(
    normalizeIdOrThrow(db, "agentTasks", taskId, "Task"),
  );
  if (!task || isEntityArchived(task) || String(task.projectId) !== projectId) {
    throw new Error("That task is not part of this project.");
  }
  return task;
}

async function notStartedProjectTask(
  db: DatabaseReader,
  projectId: string,
  taskId: string,
): Promise<Doc<"agentTasks">> {
  const task = await projectTask(db, projectId, taskId);
  const started =
    (task.status !== "todo" && task.status !== "draft") ||
    (await taskRunPending(db, task));
  if (started) {
    throw new Error(
      "That task has started. The coordinator can change only tasks that have not started; message it with send_chat_message instead.",
    );
  }
  return task;
}

async function idleProjectTask(
  db: DatabaseReader,
  projectId: string,
  taskId: string,
): Promise<Doc<"agentTasks">> {
  const task = await projectTask(db, projectId, taskId);
  const running =
    taskIsExecuting(task, await openChatEntityIdsFor(db, task._id)) ||
    (await taskRunPending(db, task)) ||
    (await chatTurnOrQueuePending(db, task._id));
  if (running) {
    throw new Error(
      "That task is running or has a run or message waiting. Wait for it to finish, or stop it, then archive it.",
    );
  }
  const openPr = (
    await listOwnerPullRequests(db, { kind: "task", taskId: task._id })
  ).find((pr) => pr.state === "draft" || pr.state === "open");
  if (openPr) {
    throw new Error(
      `That task holds open PR #${openPr.prNumber}. Merge or close the PR first, then archive the task.`,
    );
  }
  return task;
}

export const editTaskAsCoordinator = internalMutation({
  args: {
    projectId: v.string(),
    taskId: v.string(),
    phaseLabel: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const task = await notStartedProjectTask(
      ctx.db,
      args.projectId,
      args.taskId,
    );
    await assertTaskNotArchived(ctx.db, task);
    if (args.phaseLabel !== undefined) {
      await ctx.db.patch(task._id, {
        phaseLabel: args.phaseLabel.trim() || undefined,
        updatedAt: Date.now(),
      });
    }
    return null;
  },
});

export const assertCoordinatorMayArchiveTask = internalQuery({
  args: { projectId: v.string(), taskId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await idleProjectTask(ctx.db, args.projectId, args.taskId);
    return null;
  },
});

export const updateProjectSummary = internalMutation({
  args: {
    projectId: v.string(),
    userId: v.string(),
    markdown: v.string(),
  },
  returns: v.id("docs"),
  handler: async (ctx, args) => {
    const project = await getProjectWithAccess(
      ctx.db,
      normalizeIdOrThrow(ctx.db, "projects", args.projectId, "Project"),
      normalizeIdOrThrow(ctx.db, "users", args.userId, "User"),
    );
    if (!args.markdown.trim()) throw new Error("The summary cannot be empty.");
    return await upsertProjectSummary(ctx, project._id, args.markdown);
  },
});
