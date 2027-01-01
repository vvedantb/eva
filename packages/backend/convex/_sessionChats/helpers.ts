import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { getConvexSize, v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { hasSessionAccess } from "../functions";
import { getAIModelProvider } from "../validators";
import { sessionChatFields } from "../_validators/tableFields";

export const sessionChatValidator = v.object({
  _id: v.id("sessionChats"),
  _creationTime: v.number(),
  ...sessionChatFields,
});

export type SessionChatContext = {
  chat: Doc<"sessionChats">;
  session: Doc<"sessions">;
};

export async function loadSessionChat(
  db: DatabaseReader,
  chatId: Id<"sessionChats">,
): Promise<SessionChatContext | null> {
  const chat = await db.get(chatId);
  if (!chat) return null;
  const session = await db.get(chat.sessionId);
  if (!session) return null;
  return { chat, session };
}

/** The session behind a chat's parent id, which is a chat or the session itself. */
export async function resolveOwningSession(
  db: DatabaseReader,
  id: Id<"sessions"> | Id<"sessionChats">,
): Promise<Doc<"sessions"> | null> {
  const chatId = db.normalizeId("sessionChats", String(id));
  if (chatId) {
    const chat = await db.get(chatId);
    return chat ? await db.get(chat.sessionId) : null;
  }
  const sessionId = db.normalizeId("sessions", String(id));
  return sessionId ? await db.get(sessionId) : null;
}

export async function getSessionChatOrThrow(
  db: DatabaseReader,
  chatId: Id<"sessionChats">,
): Promise<SessionChatContext> {
  const context = await loadSessionChat(db, chatId);
  if (!context) throw new Error("Chat not found");
  return context;
}

export async function getSessionChatWithAccess(
  db: DatabaseReader,
  chatId: Id<"sessionChats">,
  userId: Id<"users">,
): Promise<SessionChatContext> {
  const context = await getSessionChatOrThrow(db, chatId);
  if (!(await hasSessionAccess(db, context.session, userId))) {
    throw new Error("Not authorized");
  }
  return context;
}

export async function listSessionChats(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<Doc<"sessionChats">[]> {
  return await readAllPages((cursor) =>
    pagedReader(db)
      .query("sessionChats")
      .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
}

export async function findMainChat(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<Doc<"sessionChats"> | null> {
  return await db
    .query("sessionChats")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .first();
}

export const daemonChatTargetArgs = {
  chatId: v.optional(v.id("sessionChats")),
  sessionId: v.optional(v.id("sessions")),
};

export async function resolveDaemonChatId(
  db: DatabaseReader,
  args: { chatId?: Id<"sessionChats">; sessionId?: Id<"sessions"> },
): Promise<Id<"sessionChats"> | null> {
  if (args.chatId !== undefined) return args.chatId;
  if (args.sessionId === undefined) return null;
  const mainChat = await findMainChat(db, args.sessionId);
  return mainChat?._id ?? null;
}

/** The id a chat's Claude resume key is made from (old chats keep a retired task id). */
export const sessionChatPersistenceIdValidator = v.string();

export function sessionChatPersistenceId(chat: Doc<"sessionChats">): string {
  return chat.claudePersistenceSeed ?? chat._id;
}

export function sessionChatStreamingEntityId(
  chatId: Id<"sessionChats">,
): string {
  return String(chatId);
}

export type ChatSettingsSource = Pick<
  Doc<"sessionChats">,
  | "providerAccountId"
  | "provider"
  | "lastModel"
  | "lastReasoningLevel"
  | "lastThinkingEnabled"
  | "lastUse1mContext"
  | "lastFastMode"
>;

function copyChatSettings(source: ChatSettingsSource): ChatSettingsSource {
  return {
    providerAccountId: source.providerAccountId,
    provider: source.provider,
    lastModel: source.lastModel,
    lastReasoningLevel: source.lastReasoningLevel,
    lastThinkingEnabled: source.lastThinkingEnabled,
    lastUse1mContext: source.lastUse1mContext,
    lastFastMode: source.lastFastMode,
  };
}

const LEGACY_TRANSCRIPT_PAGE_BYTES = 2 * 1024 * 1024;
const LEGACY_TRANSCRIPT_PAGE_ROWS = 500;

async function takeBoundedPage<T extends Doc<LegacyChatRowTable>>(
  rows: AsyncIterable<T>,
  maxBytes: number,
): Promise<{ page: T[]; bytes: number; full: boolean }> {
  const page: T[] = [];
  let bytes = 0;
  for await (const row of rows) {
    page.push(row);
    bytes += getConvexSize(row);
    if (bytes >= maxBytes || page.length >= LEGACY_TRANSCRIPT_PAGE_ROWS) {
      return { page, bytes, full: true };
    }
  }
  return { page, bytes, full: false };
}

async function repointPage<T extends Doc<LegacyChatRowTable>>(
  rows: AsyncIterable<T>,
  maxBytes: number,
  move: (row: T) => Promise<void>,
): Promise<{ bytes: number; full: boolean }> {
  const { page, bytes, full } = await takeBoundedPage(rows, maxBytes);
  for (const row of page) await move(row);
  return { bytes, full };
}

type LegacyChatRowTable =
  | "messages"
  | "queuedMessages"
  | "chatUiPanels"
  | "chatHtmlRenders"
  | "envVarRequests"
  | "sessionProposals";

export async function moveLegacyTranscriptPage(
  ctx: MutationCtx,
  from: Id<"sessions">,
  chatId: Id<"sessionChats">,
): Promise<boolean> {
  const moveParent = async (row: { _id: Id<LegacyChatRowTable> }) => {
    await ctx.db.patch(row._id, { parentId: chatId });
  };
  const chat = await ctx.db.get(chatId);
  const tables = [
    (left: number) =>
      repointPage(
        ctx.db
          .query("messages")
          .withIndex("by_parent", (q) => q.eq("parentId", from)),
        left,
        moveParent,
      ),
    (left: number) =>
      repointPage(
        ctx.db
          .query("queuedMessages")
          .withIndex("by_parent_and_order", (q) => q.eq("parentId", from)),
        left,
        moveParent,
      ),
    (left: number) =>
      repointPage(
        ctx.db
          .query("chatUiPanels")
          .withIndex("by_parent", (q) => q.eq("parentId", from)),
        left,
        moveParent,
      ),
    (left: number) =>
      repointPage(
        ctx.db
          .query("chatHtmlRenders")
          .withIndex("by_parent", (q) => q.eq("parentId", from)),
        left,
        moveParent,
      ),
    (left: number) =>
      repointPage(
        ctx.db
          .query("envVarRequests")
          .withIndex("by_parent", (q) => q.eq("parentId", from)),
        left,
        moveParent,
      ),
    (left: number) =>
      repointPage(
        ctx.db
          .query("sessionProposals")
          .withIndex("by_parent", (q) => q.eq("parentId", from)),
        left,
        moveParent,
      ),
  ];
  let budget = LEGACY_TRANSCRIPT_PAGE_BYTES;
  for (const repoint of tables) {
    const page = await repoint(budget);
    if (page.full) return false;
    budget -= page.bytes;
  }

  const sessionId = from;
  if (!chat) return true;
  const drafts = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("drafts")
      .withIndex("by_user_and_session", (q) =>
        q.eq("userId", chat.userId).eq("sessionId", sessionId),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const draft of drafts) {
    if (draft.kind === "sessionChat" && draft.chatId === undefined) {
      await ctx.db.patch(draft._id, { chatId });
    }
  }
  return true;
}

export async function insertMainChat(
  ctx: MutationCtx,
  session: Doc<"sessions">,
  settings: ChatSettingsSource,
): Promise<Doc<"sessionChats">> {
  const chatId = await ctx.db.insert("sessionChats", {
    activityHistoryChecked: true,
    sessionId: session._id,
    repoId: session.repoId,
    userId: session.userId,
    createdBy: session.createdBy ?? session.userId,
    updatedAt: session.updatedAt ?? Date.now(),
    claudePersistenceSeed: session._id,
    ...copyChatSettings(settings),
    ...(settings.lastModel !== undefined && settings.provider === undefined
      ? { provider: getAIModelProvider(settings.lastModel) }
      : {}),
    backgroundAgents: session.backgroundAgents,
  });
  const chat = await ctx.db.get(chatId);
  if (!chat) throw new Error("Main chat was not created");
  return chat;
}

export async function ensureMainChat(
  ctx: MutationCtx,
  session: Doc<"sessions">,
  settings: ChatSettingsSource = {},
): Promise<Doc<"sessionChats">> {
  const existing = await findMainChat(ctx.db, session._id);
  if (existing) return existing;

  const chat = await insertMainChat(ctx, session, settings);
  const moved = await moveLegacyTranscriptPage(ctx, session._id, chat._id);
  if (!moved) {
    await ctx.scheduler.runAfter(
      0,
      internal._sessionChats.mutations.moveLegacyTranscript,
      { from: session._id, chatId: chat._id },
    );
  }
  return chat;
}
