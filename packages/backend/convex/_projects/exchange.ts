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
import { linkTurnCommentsToTasks } from "./commentTasks";
import { loadWorkSession, type WorkSession } from "../_sessions/record";

export type CoordinatorLink = Infer<typeof coordinatorLinkValidator>;

export async function coordinatorLinkToTask(
  db: DatabaseReader,
  ref: Infer<typeof coordinatorTaskArgValidator>,
): Promise<CoordinatorLink & { sessionId: Id<"sessions"> }> {
  const projectId = normalizeIdOrThrow(db, "projects", ref.projectId, "Project");
  const sessionId = normalizeIdOrThrow(db, "sessions", ref.sessionId, "Session");
  const session = await loadWorkSession(db, sessionId);
  if (!session || session.projectId !== projectId) {
    throw new Error("That task is not part of this project.");
  }
  return { projectId, sessionId, direction: "to_task" };
}

export async function postTaskReportInCoordinatorChat(
  ctx: MutationCtx,
  params: {
    session: Pick<WorkSession, "_id">;
    projectId: Id<"projects">;
    text: string;
    media?: Pick<Doc<"messages">, "mediaStorageIds" | "mediaNames" | "mediaChapters">;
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
      sessionId: params.session._id,
      direction: "to_coordinator",
    },
    ...params.media,
  });
}

export async function linkCoordinatorThreadToTasks(
  ctx: MutationCtx,
  project: Doc<"projects">,
  sessionIds: readonly Id<"sessions">[],
): Promise<void> {
  const { chat } = await ensureOwnerChat(ctx, { kind: "project", project });
  await linkTurnWorkToTasks(ctx, chat._id, sessionIds);
}

async function linkTurnWorkToTasks(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
  sessionIds: readonly Id<"sessions">[],
): Promise<void> {
  await Promise.all([
    linkThreadToTasks(ctx, chatId, sessionIds),
    linkTurnCommentsToTasks(ctx, chatId, sessionIds),
  ]);
}

export const recordCoordinatorSend = internalMutation({
  args: {
    projectId: v.string(),
    sessionId: v.string(),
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
      sentToTask: { projectId: link.projectId, sessionId: link.sessionId },
    });
    await linkTurnWorkToTasks(ctx, chat._id, [link.sessionId]);
    return null;
  },
});

const exchangeTaskValidator = v.object({
  _id: v.id("sessions"),
  projectId: v.id("projects"),
  numId: v.optional(v.number()),
  title: v.string(),
});

async function projectTaskWithAccess(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
  userId: Id<"users">,
): Promise<Infer<typeof exchangeTaskValidator> | null> {
  const session = await getTaskWithAccess(db, sessionId, userId);
  if (session.projectId === undefined) return null;
  return {
    _id: session._id,
    projectId: session.projectId,
    numId: session.numId,
    title: session.title,
  };
}

/** The project session a "Message from" line names. Null: not a project session. */
export const coordinatorExchangeTask = authQuery({
  args: { sessionId: v.id("sessions") },
  returns: v.union(exchangeTaskValidator, v.null()),
  handler: async (ctx, args) =>
    await projectTaskWithAccess(ctx.db, args.sessionId, ctx.userId),
});

export const coordinatorExchangeTasks = authQuery({
  args: { sessionIds: v.array(v.id("sessions")) },
  returns: v.array(
    v.object({
      ...exchangeTaskValidator.fields,
      path: v.optional(v.string()),
    }),
  ),
  handler: async (ctx, args) => {
    const rows = await Promise.all(
      args.sessionIds.slice(0, LIST_LIMIT).map(async (sessionId) => {
        const session = await getTaskWithAccess(ctx.db, sessionId, ctx.userId);
        if (session.projectId === undefined) return null;
        const [project, repo] = await Promise.all([
          ctx.db.get(session.projectId),
          ctx.db.get(session.repoId),
        ]);
        return {
          _id: session._id,
          projectId: session.projectId,
          numId: session.numId,
          title: session.title,
          path:
            repo && project?.numId !== undefined && session.numId !== undefined
              ? projectTaskHref(repo, project.numId, session.numId)
              : undefined,
        };
      }),
    );
    return rows.filter((row) => row !== null);
  },
});

/**
 * Every message between a task and its project's coordinator, both
 * directions, oldest first (the latest `LIST_LIMIT`). Read-only. `sessionId`
 * comes from the URL; a malformed one reads as no exchange.
 */
export const coordinatorExchange = authQuery({
  args: { sessionId: v.string() },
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
    const sessionId = ctx.db.normalizeId("sessions", args.sessionId);
    if (!sessionId) return null;
    const task = await projectTaskWithAccess(ctx.db, sessionId, ctx.userId);
    if (!task) return null;
    const rows = await ctx.db
      .query("messages")
      .withIndex("by_coordinator_session", (q) =>
        q.eq("coordinatorLink.sessionId", task._id),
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
