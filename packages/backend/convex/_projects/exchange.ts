import { v, type Infer } from "convex/values";
import { projectTaskHref } from "@eva/shared";
import {
  internalMutation,
  type DatabaseReader,
  type MutationCtx,
} from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { LIST_LIMIT } from "../_shared/readLimits";
import { authQuery, getTaskWithAccess, normalizeIdOrThrow } from "../functions";
import {
  coordinatorLinkValidator,
  type coordinatorTaskArgValidator,
} from "../validators";
import { ensureOwnerChat } from "../_sessions/ownedSession";
import { linkThreadToTasks } from "../_messages/replies";

export type CoordinatorLink = Infer<typeof coordinatorLinkValidator>;

/**
 * The stamp on a coordinator's message to its task. Throws when the task is
 * not part of the project.
 */
export async function coordinatorLinkToTask(
  db: DatabaseReader,
  ref: Infer<typeof coordinatorTaskArgValidator>,
): Promise<CoordinatorLink> {
  const projectId = normalizeIdOrThrow(db, "projects", ref.projectId, "Project");
  const taskId = normalizeIdOrThrow(db, "agentTasks", ref.taskId, "Task");
  const task = await db.get(taskId);
  if (!task || task.projectId !== projectId) {
    throw new Error("That task is not part of this project.");
  }
  return { projectId, taskId, direction: "to_task" };
}

/**
 * Posts a task's report, question or captures in its coordinator's chat as a
 * row of its own, stamped so the chat shows who sent it. No turn: the
 * coordinator reads it through its wake-up or its next turn's task table.
 */
export async function postTaskReportInCoordinatorChat(
  ctx: MutationCtx,
  params: {
    task: Doc<"agentTasks">;
    projectId: Id<"projects">;
    text: string;
    media?: Pick<Doc<"messages">, "mediaStorageIds" | "mediaNames">;
  },
): Promise<void> {
  const project = await ctx.db.get(params.projectId);
  if (!project) return;
  const { chat } = await ensureOwnerChat(ctx, { kind: "project", project });
  await ctx.db.insert("messages", {
    parentId: chat._id,
    role: "user",
    content: params.text,
    timestamp: Date.now(),
    userId: project.userId,
    sentViaOrchestrator: true,
    coordinatorLink: {
      projectId: params.projectId,
      taskId: params.task._id,
      direction: "to_coordinator",
    },
    ...params.media,
  });
}

/**
 * Links the thread the coordinator is answering, if any, to the tasks it
 * just created or messaged. A later reply in that thread then shows Eva the
 * change those tasks made, so she can revert it through the same task.
 */
export async function linkCoordinatorThreadToTasks(
  ctx: MutationCtx,
  project: Doc<"projects">,
  taskIds: readonly Id<"agentTasks">[],
): Promise<void> {
  const { chat } = await ensureOwnerChat(ctx, { kind: "project", project });
  await linkThreadToTasks(ctx, chat._id, taskIds);
}

/**
 * Keeps a copy of the coordinator's message to one task in the coordinator's
 * own chat, so the chat shows what it sent ("Messaged #20"). No turn.
 */
export const recordCoordinatorSend = internalMutation({
  args: {
    projectId: v.string(),
    taskId: v.string(),
    message: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const link = await coordinatorLinkToTask(ctx.db, args);
    const project = await ctx.db.get(link.projectId);
    if (!project) return null;
    const { chat } = await ensureOwnerChat(ctx, { kind: "project", project });
    await ctx.db.insert("messages", {
      parentId: chat._id,
      role: "user",
      content: args.message,
      timestamp: Date.now(),
      userId: project.userId,
      sentViaOrchestrator: true,
      sentToTask: { projectId: link.projectId, taskId: link.taskId },
    });
    await linkThreadToTasks(ctx, chat._id, [link.taskId]);
    return null;
  },
});

const exchangeTaskValidator = v.object({
  _id: v.id("agentTasks"),
  projectId: v.id("projects"),
  taskNumber: v.optional(v.number()),
  title: v.string(),
});

async function projectTaskWithAccess(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
  userId: Id<"users">,
): Promise<Infer<typeof exchangeTaskValidator> | null> {
  const task = await getTaskWithAccess(db, taskId, userId);
  if (task.projectId === undefined) return null;
  return {
    _id: task._id,
    projectId: task.projectId,
    taskNumber: task.taskNumber,
    title: task.title,
  };
}

/** The task a "Message from" line names. Null: not a project task. */
export const coordinatorExchangeTask = authQuery({
  args: { taskId: v.id("agentTasks") },
  returns: v.union(exchangeTaskValidator, v.null()),
  handler: async (ctx, args) =>
    await projectTaskWithAccess(ctx.db, args.taskId, ctx.userId),
});

/**
 * The tasks a grouped "Messaged" / "Messages from" line names, in the order
 * given, with the web path of each task's page. A task that is not a project
 * task is left out.
 */
export const coordinatorExchangeTasks = authQuery({
  args: { taskIds: v.array(v.id("agentTasks")) },
  returns: v.array(
    v.object({
      ...exchangeTaskValidator.fields,
      path: v.optional(v.string()),
    }),
  ),
  handler: async (ctx, args) => {
    const rows = await Promise.all(
      args.taskIds.slice(0, LIST_LIMIT).map(async (taskId) => {
        const task = await getTaskWithAccess(ctx.db, taskId, ctx.userId);
        if (task.projectId === undefined) return null;
        const project = await ctx.db.get(task.projectId);
        const repoId = task.repoId ?? project?.repoId;
        const repo = repoId ? await ctx.db.get(repoId) : null;
        return {
          _id: task._id,
          projectId: task.projectId,
          taskNumber: task.taskNumber,
          title: task.title,
          path:
            repo && project?.numId !== undefined && task.numId !== undefined
              ? projectTaskHref(repo, project.numId, task.numId)
              : undefined,
        };
      }),
    );
    return rows.filter((row) => row !== null);
  },
});

/**
 * Every message between a task and its project's coordinator, both
 * directions, oldest first (the latest `LIST_LIMIT`). Read-only. `taskId`
 * comes from the URL; a malformed one reads as no exchange.
 */
export const coordinatorExchange = authQuery({
  args: { taskId: v.string() },
  returns: v.union(
    v.object({
      task: exchangeTaskValidator,
      messages: v.array(
        v.object({
          _id: v.id("messages"),
          direction: coordinatorLinkValidator.fields.direction,
          content: v.string(),
          timestamp: v.number(),
        }),
      ),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const taskId = ctx.db.normalizeId("agentTasks", args.taskId);
    if (!taskId) return null;
    const task = await projectTaskWithAccess(ctx.db, taskId, ctx.userId);
    if (!task) return null;
    const rows = await ctx.db
      .query("messages")
      .withIndex("by_coordinator_task", (q) =>
        q.eq("coordinatorLink.taskId", task._id),
      )
      .order("desc")
      .take(LIST_LIMIT);
    const messages = rows.flatMap((row) =>
      row.coordinatorLink?.projectId === task.projectId
        ? [
            {
              _id: row._id,
              direction: row.coordinatorLink.direction,
              content: row.content,
              timestamp: row.timestamp,
            },
          ]
        : [],
    );
    return { task, messages: messages.reverse() };
  },
});
