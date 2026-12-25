import { coordinatorProjectId } from "./_sessions/record";
import { ConvexError, v } from "convex/values";
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import type { DatabaseWriter, MutationCtx } from "./_generated/server";
import { internalMutation } from "./_generated/server";
import { authQuery, authMutation, hasRepoAccess } from "./functions";
import { recordAnsweredQuestion } from "./chatLog";
import { parsePendingQuestion } from "@eva/shared/pendingQuestion";
import { resolveMobileChat } from "./_mobile/chatTarget";
import { schedulePush } from "./push";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "./_shared/readLimits";
import { pinnedQuestionValidator } from "./_validators/tableFields";
import { isTaskEvent, newestChatRow } from "./_messages/taskEvents";
import { findOpenTurn } from "./_chat/turnStore";

async function listEntityQuestions(
  db: GenericDatabaseReader<DataModel>,
  entityId: string,
): Promise<Doc<"pendingQuestions">[]> {
  return await readAllPages((cursor) =>
    pagedReader(db)
      .query("pendingQuestions")
      .withIndex("by_entity", (q) => q.eq("entityId", entityId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
}

function chatMessageParentId(
  db: GenericDatabaseReader<DataModel>,
  entityId: string,
): Doc<"messages">["parentId"] | null {
  return (
    db.normalizeId("sessionChats", entityId) ??
    db.normalizeId("sessions", entityId)
  );
}

/**
 * Called when the turn that asked is gone (sandbox stop, timeout, stall): its
 * rows can never be claimed, and a row left behind hides the composer. Moves
 * the question onto the chat's last message as `pendingQuestion` — the field
 * the after-turn question card reads — then deletes the rows. A question whose
 * answer the agent already took is only deleted. Answering that
 * card sends a normal chat message, which resumes the sandbox and the agent
 * session. The question moves only while the asker's assistant message is
 * still the latest one; if the user already wrote since, it is just dropped.
 */
export async function detachPendingQuestions(
  db: DatabaseWriter,
  entityId: string,
): Promise<void> {
  const rows = await listEntityQuestions(db, entityId);
  if (rows.length === 0) return;
  const latestQuestion = rows
    .filter((row) => row.claimedAt === undefined)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  const parentId = latestQuestion ? chatMessageParentId(db, entityId) : null;
  const last = parentId ? await newestChatRow(db, parentId) : null;
  if (latestQuestion && last && last.role === "assistant" && last.isSystemAlert !== true) {
    await db.patch(last._id, { pendingQuestion: latestQuestion.payload });
  }
  for (const row of rows) {
    await db.delete(row._id);
  }
}

/**
 * The chat's open after-turn question: the newest message is an assistant
 * reply that carries `pendingQuestion`. Any later message closes it, except a
 * system alert ("Sandbox paused"), which answers nothing. The apps show the
 * card by the same rule (`savedQuestionOf`).
 */
export async function findOpenChatQuestion(
  db: GenericDatabaseReader<DataModel>,
  parentId: Doc<"messages">["parentId"],
): Promise<Doc<"messages"> | null> {
  for await (const row of db
    .query("messages")
    .withIndex("by_parent", (q) => q.eq("parentId", parentId))
    .order("desc")) {
    if (row.isSystemAlert === true || isTaskEvent(row)) continue;
    return row.role === "assistant" && row.pendingQuestion ? row : null;
  }
  return null;
}

/** One-off ops escape hatch: detach stale rows for an entity via `npx convex run`. */
export const clearForEntity = internalMutation({
  args: { entityId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await detachPendingQuestions(ctx.db, args.entityId);
    return null;
  },
});

async function repoIdForQuestionEntity(
  db: GenericDatabaseReader<DataModel>,
  entityId: string,
): Promise<Id<"githubRepos"> | undefined> {
  const chatId = db.normalizeId("sessionChats", entityId);
  if (chatId) return (await db.get(chatId))?.repoId;
  const sessionId = db.normalizeId("sessions", entityId);
  if (sessionId) return (await db.get(sessionId))?.repoId;
  return undefined;
}

async function questionEntityAccess(
  db: GenericDatabaseReader<DataModel>,
  entityId: string,
  userId: Id<"users">,
): Promise<"allowed" | "denied" | "unknown"> {
  const repoId = await repoIdForQuestionEntity(db, entityId);
  if (repoId === undefined) return "unknown";
  return (await hasRepoAccess(db, repoId, userId)) ? "allowed" : "denied";
}

const activeQuestionValidator = v.union(
  v.object({ toolUseId: v.string(), payload: v.string() }),
  v.null(),
);

async function nonBlockingCoordinatorChatId(
  db: GenericDatabaseReader<DataModel>,
  entityId: string,
): Promise<Id<"sessionChats"> | null> {
  const chatId = db.normalizeId("sessionChats", entityId);
  const chat = chatId ? await db.get(chatId) : null;
  const session = chat ? await db.get(chat.sessionId) : null;
  return chatId && session && coordinatorProjectId(session) !== undefined ? chatId : null;
}

async function pushQuestion(
  ctx: MutationCtx & { userId: Id<"users"> },
  entityId: string,
  payload: string,
): Promise<void> {
  const resolved = await resolveMobileChat(ctx.db, entityId);
  if (!resolved) return;
  await schedulePush(ctx, {
    userId: ctx.userId,
    title: resolved.chat.title,
    body: parsePendingQuestion(payload)?.[0]?.question,
    data: { target: entityId },
  });
}

/**
 * Publishes a question for the UI (sandbox token). `blocks` tells the sandbox
 * whether to wait for the answer.
 *
 * A coordinator chat pins the question on the chat and returns
 * `blocks: false`: the turn ends at once, and the answer comes back as a new
 * user turn. Every other chat blocks: it clears any prior rows for the entity
 * first — only one turn runs at a time per entity, so a leftover row (e.g. from
 * a cancelled turn) must never shadow the current question. The sandbox posts
 * again when a reply is lost, so a repeat keeps the row and any answer on it.
 */
export const post = authMutation({
  args: { entityId: v.string(), toolUseId: v.string(), payload: v.string() },
  returns: v.object({ blocks: v.boolean() }),
  handler: async (ctx, args) => {
    const access = await questionEntityAccess(
      ctx.db,
      args.entityId,
      ctx.userId,
    );
    if (access === "denied") throw new Error("Not authorized");
    const pinChatId = await nonBlockingCoordinatorChatId(ctx.db, args.entityId);
    if (pinChatId) {
      const [chat, turn] = await Promise.all([
        ctx.db.get(pinChatId),
        findOpenTurn(ctx, pinChatId),
      ]);
      const previous = chat?.pinnedQuestion;
      await ctx.db.patch(pinChatId, {
        pinnedQuestion: {
          payload: args.payload,
          askedAt: Date.now(),
          messageId: turn?.placeholderMessageId,
        },
      });
      if (previous?.payload !== args.payload) {
        await pushQuestion(ctx, args.entityId, args.payload);
      }
      return { blocks: false };
    }
    const stale = await listEntityQuestions(ctx.db, args.entityId);
    const isRepost = stale.some(
      (row) =>
        row.toolUseId === args.toolUseId && row.payload === args.payload,
    );
    if (isRepost) return { blocks: true };
    for (const row of stale) {
      await ctx.db.delete(row._id);
    }
    await ctx.db.insert("pendingQuestions", {
      entityId: args.entityId,
      toolUseId: args.toolUseId,
      payload: args.payload,
      createdAt: Date.now(),
    });
    await pushQuestion(ctx, args.entityId, args.payload);
    return { blocks: true };
  },
});

/** A coordinator chat's pinned question, open until the person answers it. */
export const getPinned = authQuery({
  args: { entityId: v.string() },
  returns: v.union(pinnedQuestionValidator, v.null()),
  handler: async (ctx, args) => {
    const access = await questionEntityAccess(
      ctx.db,
      args.entityId,
      ctx.userId,
    );
    if (access !== "allowed") return null;
    const chatId = ctx.db.normalizeId("sessionChats", args.entityId);
    const chat = chatId ? await ctx.db.get(chatId) : null;
    return chat?.pinnedQuestion ?? null;
  },
});

/**
 * Unpins an answered question (signed-in user), after the client sent the
 * answer as a chat message. `askedAt` names the question answered, so a late
 * call cannot clear a newer one.
 */
export const closePinned = authMutation({
  args: { entityId: v.string(), askedAt: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const access = await questionEntityAccess(
      ctx.db,
      args.entityId,
      ctx.userId,
    );
    if (access !== "allowed") throw new Error("Not authorized");
    const chatId = ctx.db.normalizeId("sessionChats", args.entityId);
    const chat = chatId ? await ctx.db.get(chatId) : null;
    if (chatId && chat?.pinnedQuestion?.askedAt === args.askedAt) {
      await ctx.db.patch(chatId, { pinnedQuestion: undefined });
    }
    return null;
  },
});

/** The oldest unanswered question for an entity, for the UI to render. */
export const getActive = authQuery({
  args: { entityId: v.string() },
  returns: activeQuestionValidator,
  handler: async (ctx, args) => {
    const access = await questionEntityAccess(
      ctx.db,
      args.entityId,
      ctx.userId,
    );
    if (access !== "allowed") return null;
    const rows = await listEntityQuestions(ctx.db, args.entityId);
    const pending = rows
      .filter((row) => row.answer === undefined)
      .sort((a, b) => a.createdAt - b.createdAt)[0];
    if (!pending) return null;
    return { toolUseId: pending.toolUseId, payload: pending.payload };
  },
});

/**
 * Records the user's answer (signed-in user), unblocking the paused turn. The
 * first answer stands: a later one, or one to a closed question, is refused.
 */
export const answer = authMutation({
  args: { entityId: v.string(), toolUseId: v.string(), answer: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const access = await questionEntityAccess(
      ctx.db,
      args.entityId,
      ctx.userId,
    );
    if (access !== "allowed") throw new Error("Not authorized");
    const existing = await ctx.db
      .query("pendingQuestions")
      .withIndex("by_entity_tool", (q) =>
        q.eq("entityId", args.entityId).eq("toolUseId", args.toolUseId),
      )
      .first();
    if (!existing) throw new ConvexError("This question is no longer open");
    if (existing.answer !== undefined) {
      throw new ConvexError("This question was already answered");
    }
    await ctx.db.patch(existing._id, {
      answer: args.answer,
      answeredAt: Date.now(),
    });
    return null;
  },
});

const claimArgs = { entityId: v.string(), toolUseId: v.string() };
const claimResult = v.object({ answer: v.union(v.string(), v.null()) });

async function claimQuestion(
  ctx: MutationCtx & { userId: Id<"users"> },
  args: { entityId: string; toolUseId: string },
  mode: "claim" | "release",
): Promise<{ answer: string | null }> {
  const access = await questionEntityAccess(ctx.db, args.entityId, ctx.userId);
  if (access === "denied") throw new Error("Not authorized");
  const existing = await ctx.db
    .query("pendingQuestions")
    .withIndex("by_entity_tool", (q) =>
      q.eq("entityId", args.entityId).eq("toolUseId", args.toolUseId),
    )
    .first();
  if (!existing) return { answer: null };
  if (existing.answer === undefined) {
    if (mode === "release") await ctx.db.delete(existing._id);
    return { answer: null };
  }
  if (existing.claimedAt === undefined) {
    await recordAnsweredQuestion(
      ctx,
      args.entityId,
      existing.payload,
      existing.answer,
    );
    await ctx.db.patch(existing._id, { claimedAt: Date.now() });
  }
  return { answer: existing.answer };
}

/**
 * Claims the answer for the sandbox (sandbox token). The row stays until the
 * next question or a stop, so a claim repeated after a lost reply gets the
 * same answer.
 */
export const claimAnswer = authMutation({
  args: claimArgs,
  returns: claimResult,
  handler: async (ctx, args) => await claimQuestion(ctx, args, "claim"),
});

/**
 * The paused turn stops waiting (sandbox token): claims an answer that just
 * landed, else deletes the row. The daemon then ends the turn with the
 * question saved on its message, so the card stays on screen.
 */
export const release = authMutation({
  args: claimArgs,
  returns: claimResult,
  handler: async (ctx, args) => await claimQuestion(ctx, args, "release"),
});
