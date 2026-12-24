import { v } from "convex/values";
import { formatChipToken } from "@eva/shared/mentionText";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import {
  assertMessageParentAccess,
  authMutation,
  authQuery,
} from "./functions";
import {
  chatParentIdValidator,
  chatRecapKindValidator,
  type ChatParentId,
} from "./validators";
import {
  chatSourceArgFromFields,
  chatSourceFieldsForEntityId,
  listRowsForChatSource,
} from "./_chatSource/helpers";
import { listProjectTasks } from "./_projects/scheduler";
import { coordinatorProjectId } from "./_sessions/record";
import { findMainChat } from "./_sessionChats/helpers";
import { isTaskEvent } from "./_messages/taskEvents";

export const RECAP_AWAY_MS = 30 * 60 * 1000;
export const RECAP_REVISIT_MS = 4 * 60 * 60 * 1000;

const RECAP_WRITER_LIMIT_MS = 11 * 60 * 1000;
const MESSAGES_PER_CHAT = 60;
const TASK_CHATS_MAX = 20;
const MESSAGES_PER_TASK_CHAT = 10;
const MESSAGE_START_MARGIN_MS = 60 * 60 * 1000;
const MESSAGE_CLIP = 1_200;
const DIGEST_BUDGET = 16_000;

const recapRowValidator = v.object({
  _id: v.id("chatRecaps"),
  kind: chatRecapKindValidator,
  since: v.number(),
  createdAt: v.number(),
  text: v.optional(v.string()),
});

function getRecapRow(
  db: QueryCtx["db"],
  userId: Id<"users">,
  parentId: ChatParentId,
): Promise<Doc<"chatRecaps"> | null> {
  return db
    .query("chatRecaps")
    .withIndex("by_user_parent", (q) =>
      q.eq("userId", userId).eq("parentId", parentId),
    )
    .unique();
}

const RECAP_KEEP_ON_REOPEN_MS = 60_000;

export async function expireRecap(
  ctx: MutationCtx,
  userId: Id<"users">,
  parentId: ChatParentId,
  now: number,
): Promise<void> {
  const existing = await getRecapRow(ctx.db, userId, parentId);
  if (existing && now - existing.createdAt > RECAP_KEEP_ON_REOPEN_MS) {
    await ctx.db.delete(existing._id);
  }
}

/**
 * Called from `markRead` on every open of a chat the user has seen before,
 * with the read row as it was. Starts a recap when they were away long
 * enough:
 * - a turn finished since they read it, and `RECAP_AWAY_MS` passed: "away",
 *   covering what happened since they last saw the chat;
 * - nothing new, but `RECAP_REVISIT_MS` passed: "full", the whole chat, so
 *   they find where they left off.
 */
export async function maybeStartRecap(
  ctx: MutationCtx,
  input: {
    userId: Id<"users">;
    parentId: ChatParentId;
    lastReadAt: number;
    lastSeenAt: number;
    lastTurnFinishedAt: number | undefined;
    now: number;
  },
): Promise<void> {
  if (input.lastTurnFinishedAt === undefined) return;
  const awayMs = input.now - input.lastSeenAt;
  const missedTurn = input.lastTurnFinishedAt > input.lastReadAt;
  if (missedTurn ? awayMs < RECAP_AWAY_MS : awayMs < RECAP_REVISIT_MS) return;
  await startRecap(ctx, {
    userId: input.userId,
    parentId: input.parentId,
    kind: missedTurn ? "away" : "full",
    since: missedTurn ? input.lastSeenAt : 0,
    now: input.now,
  });
}

async function startRecap(
  ctx: MutationCtx,
  input: {
    userId: Id<"users">;
    parentId: ChatParentId;
    kind: Doc<"chatRecaps">["kind"];
    since: number;
    now: number;
  },
): Promise<void> {
  const existing = await getRecapRow(ctx.db, input.userId, input.parentId);
  if (existing) await ctx.db.delete(existing._id);
  const recapId = await ctx.db.insert("chatRecaps", {
    userId: input.userId,
    parentId: input.parentId,
    kind: input.kind,
    since: input.since,
    createdAt: input.now,
  });
  await ctx.scheduler.runAfter(0, internal.textGen.generateChatRecap, {
    recapId,
  });
}

/**
 * "Recap chat" in the chat menu: a recap of the whole chat. A second click
 * while one is still being written does nothing; a writer past the action time
 * limit is dead, so the click starts a new one.
 */
export const requestFull = authMutation({
  args: { parentId: chatParentIdValidator },
  returns: v.null(),
  handler: async (ctx, args) => {
    await assertMessageParentAccess(ctx.db, args.parentId, ctx.userId);
    const existing = await getRecapRow(ctx.db, ctx.userId, args.parentId);
    const now = Date.now();
    if (
      existing?.kind === "full" &&
      existing.text === undefined &&
      now - existing.createdAt < RECAP_WRITER_LIMIT_MS
    ) {
      return null;
    }
    await startRecap(ctx, {
      userId: ctx.userId,
      parentId: args.parentId,
      kind: "full",
      since: 0,
      now,
    });
    return null;
  },
});

/** The open chat's recap for the caller, or null. Text unset while it is written. */
export const forChat = authQuery({
  args: { parentId: chatParentIdValidator },
  returns: v.union(v.null(), recapRowValidator),
  handler: async (ctx, args) => {
    await assertMessageParentAccess(ctx.db, args.parentId, ctx.userId);
    const row = await getRecapRow(ctx.db, ctx.userId, args.parentId);
    if (!row) return null;
    return {
      _id: row._id,
      kind: row.kind,
      since: row.since,
      createdAt: row.createdAt,
      ...(row.text !== undefined ? { text: row.text } : {}),
    };
  },
});

export const dismiss = authMutation({
  args: { recapId: v.id("chatRecaps") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.recapId);
    if (row && row.userId === ctx.userId) await ctx.db.delete(row._id);
    return null;
  },
});

interface RecapChat {
  parentId: ChatParentId;
  label: string;
}

async function recapChats(
  ctx: QueryCtx,
  parentId: ChatParentId,
  since: number,
): Promise<{ chats: RecapChat[]; sessionIds: Id<"sessions">[] }> {
  const chatId = ctx.db.normalizeId("sessionChats", parentId);
  const chat = chatId ? await ctx.db.get(chatId) : null;
  const session = chat ? await ctx.db.get(chat.sessionId) : null;
  const projectId = session ? coordinatorProjectId(session) : undefined;
  if (!chat || projectId === undefined) {
    return { chats: [{ parentId, label: "This chat" }], sessionIds: [] };
  }
  const chats: RecapChat[] = [{ parentId: chat._id, label: "Project chat" }];
  const sessionIds: Id<"sessions">[] = [];
  const childSessions = (await listProjectTasks(ctx.db, projectId))
    .filter((child) => (child.lastTurnFinishedAt ?? 0) > since)
    .sort((a, b) => (b.lastTurnFinishedAt ?? 0) - (a.lastTurnFinishedAt ?? 0))
    .slice(0, TASK_CHATS_MAX);
  const childChats = await Promise.all(
    childSessions.map((child) => findMainChat(ctx.db, child._id)),
  );
  for (const [index, child] of childSessions.entries()) {
    const childChat = childChats[index];
    if (!childChat) continue;
    sessionIds.push(child._id);
    chats.push({
      parentId: childChat._id,
      label: formatChipToken("hash", child.title, child._id),
    });
  }
  return { chats, sessionIds };
}

function clip(text: string, limit: number): string {
  const trimmed = text.trim();
  return trimmed.length <= limit ? trimmed : `${trimmed.slice(0, limit - 1)}…`;
}

/**
 * Everything the model needs: the transcript since the read time (newest
 * kept when it runs over budget, then oldest first), the chat's Log entries
 * from the same span, and the session ids it may link.
 */
export const recapContext = internalQuery({
  args: { recapId: v.id("chatRecaps") },
  returns: v.union(
    v.null(),
    v.object({
      kind: chatRecapKindValidator,
      awayMs: v.number(),
      transcript: v.string(),
      log: v.string(),
      allowedIds: v.array(v.string()),
    }),
  ),
  handler: async (ctx, args) => {
    const recap = await ctx.db.get(args.recapId);
    if (!recap) return null;
    const { chats, sessionIds } = await recapChats(
      ctx,
      recap.parentId,
      recap.since,
    );
    const lines: { at: number; text: string }[] = [];
    const createdAfter = recap.since - MESSAGE_START_MARGIN_MS;
    const chatRows = await Promise.all(
      chats.map((chat, index) =>
        ctx.db
          .query("messages")
          .withIndex("by_parent", (q) =>
            q.eq("parentId", chat.parentId).gt("_creationTime", createdAfter),
          )
          .order("desc")
          .take(index === 0 ? MESSAGES_PER_CHAT : MESSAGES_PER_TASK_CHAT),
      ),
    );
    for (const [index, chat] of chats.entries()) {
      const rows = chatRows[index] ?? [];
      for (const row of rows) {
        const at = row.finishedAt ?? row.timestamp;
        if (at <= recap.since || row.isSystemAlert === true) continue;
        if (isTaskEvent(row)) continue;
        const who = row.role === "user" ? "User" : "Agent";
        const where = chats.length > 1 ? `[${chat.label}] ` : "";
        lines.push({
          at,
          text: `${where}${who}: ${clip(row.content, MESSAGE_CLIP)}`,
        });
      }
    }
    lines.sort((a, b) => b.at - a.at);
    const kept: string[] = [];
    let used = 0;
    for (const line of lines) {
      if (used + line.text.length > DIGEST_BUDGET) break;
      kept.push(line.text);
      used += line.text.length;
    }
    kept.reverse();

    const fields = await chatSourceFieldsForEntityId(ctx.db, recap.parentId);
    const source = fields ? chatSourceArgFromFields(fields) : null;
    const logRows = source
      ? await listRowsForChatSource(
          ctx,
          "chatLogEntries",
          source,
          createdAfter,
        )
      : [];
    const log = logRows
      .filter((row) => row.createdAt > recap.since)
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((row) => `- ${row.kind}: ${row.title}`)
      .join("\n");

    return {
      kind: recap.kind,
      awayMs: recap.createdAt - recap.since,
      transcript: kept.join("\n\n"),
      log,
      allowedIds: sessionIds.map(String),
    };
  },
});

/** Saves the text; an empty one (nothing to say, or a failed call) drops the row. */
export const applyRecap = internalMutation({
  args: { recapId: v.id("chatRecaps"), text: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.recapId);
    if (!row) return null;
    if (args.text.trim() === "") {
      await ctx.db.delete(row._id);
      return null;
    }
    await ctx.db.patch(row._id, { text: args.text.trim() });
    return null;
  },
});
