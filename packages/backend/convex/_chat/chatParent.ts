import type { DatabaseReader } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { findMainChat } from "../_sessionChats/helpers";
import type { ChatEntityKind } from "../_validators/enums";
import { findCoordinatorSession } from "../_sessions/owner";
import { sessionIdOfTask } from "../_sessions/record";
import { newestChatRow } from "../_messages/taskEvents";

type ChatParentId = Id<"sessionChats"> | Id<"sessions">;

/**
 * A stored chat parent id as a session, chat or project id. Null for a task
 * id: old shape until tasksIntoSessions runs (the migration re-points it).
 */
export function liveChatParentId(
  db: DatabaseReader,
  id: string,
): Id<"sessionChats"> | Id<"sessions"> | Id<"projects"> | null {
  return (
    db.normalizeId("sessionChats", id) ??
    db.normalizeId("sessions", id) ??
    db.normalizeId("projects", id)
  );
}

export function chatParentIdOf(
  db: DatabaseReader,
  entityId: string,
): ChatParentId | null {
  return (
    db.normalizeId("sessionChats", entityId) ??
    db.normalizeId("sessions", entityId)
  );
}

/** Old shape until tasksIntoSessions runs: a task id resolves to its session. */
export async function resolveChatParent(
  db: DatabaseReader,
  entityKind: ChatEntityKind,
  entityId: string,
): Promise<ChatParentId | null> {
  if (entityKind === "session") {
    const chatId = db.normalizeId("sessionChats", entityId);
    if (chatId) return chatId;
    const sessionId = db.normalizeId("sessions", entityId);
    if (!sessionId) return null;
    const mainChat = await findMainChat(db, sessionId);
    return mainChat?._id ?? null;
  }
  if (entityKind === "task") {
    const taskId = db.normalizeId("agentTasks", entityId);
    const sessionId =
      db.normalizeId("sessions", entityId) ??
      (taskId ? await sessionIdOfTask(db, taskId) : undefined);
    return sessionId ? ((await findMainChat(db, sessionId))?._id ?? null) : null;
  }
  const projectId = db.normalizeId("projects", entityId);
  if (!projectId) return null;
  const session = await findCoordinatorSession(db, projectId);
  return session ? ((await findMainChat(db, session._id))?._id ?? null) : null;
}

export async function latestChatMessageId(
  db: DatabaseReader,
  parentId: ChatParentId,
): Promise<Id<"messages"> | undefined> {
  return (await newestChatRow(db, parentId))?._id;
}

export async function chatTurnAnchor(
  db: DatabaseReader,
  entityKind: ChatEntityKind,
  entityId: string,
): Promise<{ chatParentId: ChatParentId; messageId?: Id<"messages"> } | null> {
  const chatParentId = await resolveChatParent(db, entityKind, entityId);
  if (!chatParentId) return null;
  const messageId = await latestChatMessageId(db, chatParentId);
  return { chatParentId, ...(messageId ? { messageId } : {}) };
}
