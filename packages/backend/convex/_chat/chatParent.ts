import type { DatabaseReader } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { findMainChat } from "../_sessionChats/helpers";
import type { ChatEntityKind } from "../_validators/enums";
import { findOwnedSession } from "../_sessions/owner";
import { findWorkChat } from "../_sessions/ownerState";
import { newestChatRow } from "../_messages/taskEvents";

type ChatParentId = Id<"sessionChats"> | Id<"sessions">;

export function chatParentIdOf(
  db: DatabaseReader,
  entityId: string,
): ChatParentId | null {
  return (
    db.normalizeId("sessionChats", entityId) ??
    db.normalizeId("sessions", entityId)
  );
}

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
    const task = taskId ? await db.get(taskId) : null;
    if (!task) return null;
    const taskChat = await findWorkChat(db, { kind: "task", task });
    return taskChat?.chat._id ?? null;
  }
  const projectId = db.normalizeId("projects", entityId);
  if (!projectId) return null;
  const session = await findOwnedSession(db, { kind: "project", projectId });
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
