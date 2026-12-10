import { v } from "convex/values";
import { isSystemSentMessage } from "@eva/shared";
import { internalMutation, type MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { findOpenTurn } from "../_chat/turnStore";
import { sessionOwner } from "../_sessions/owner";
import { isCoordinatorWakePrompt } from "./coordinatorWakeDelivery";

const PERSON_CHECK_LIMIT = 50;

const quietReplyResultValidator = v.union(
  v.literal("quiet"),
  v.literal("not_coordinator_chat"),
  v.literal("no_turn"),
  v.literal("not_a_wake"),
  v.literal("person_message"),
);

/** A person's own message in the chat after `after` (a creation time). */
async function personMessageSince(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
  after: number,
): Promise<boolean> {
  const rows = await ctx.db
    .query("messages")
    .withIndex("by_parent", (q) =>
      q.eq("parentId", chatId).gt("_creationTime", after),
    )
    .take(PERSON_CHECK_LIMIT);
  return rows.some(
    (row) =>
      row.role === "user" && !row.isSystemAlert && !isSystemSentMessage(row),
  );
}

/** The open turn's reply row when it may fold quietly, or why it may not. */
async function quietReplyTarget(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
): Promise<
  | { ok: true; reply: Doc<"messages"> }
  | { ok: false; reason: "no_turn" | "not_a_wake" | "person_message" }
> {
  const turn = await findOpenTurn(ctx, chatId);
  const reply =
    turn?.placeholderMessageId !== undefined
      ? await ctx.db.get(turn.placeholderMessageId)
      : null;
  if (!turn || !reply) return { ok: false, reason: "no_turn" };
  if (turn.replyTo !== undefined || !isCoordinatorWakePrompt(turn.prompt)) {
    return { ok: false, reason: "not_a_wake" };
  }
  if (await personMessageSince(ctx, chatId, reply._creationTime)) {
    return { ok: false, reason: "person_message" };
  }
  return { ok: true, reply };
}

/**
 * `quiet_reply`: the coordinator's open turn answers an automatic wake-up and
 * needs nothing from the person, so its reply folds into the grouped
 * "Project update" line. Only a wake-up turn can be quiet; a turn that a
 * person's message reached (steered in) always stays a full reply.
 */
export const markQuietReply = internalMutation({
  args: { projectId: v.string(), chatId: v.string() },
  returns: quietReplyResultValidator,
  handler: async (ctx, args) => {
    const projectId = ctx.db.normalizeId("projects", args.projectId);
    const chatId = ctx.db.normalizeId("sessionChats", args.chatId);
    const chat = chatId ? await ctx.db.get(chatId) : null;
    const session = chat ? await ctx.db.get(chat.sessionId) : null;
    const owner = session ? sessionOwner(session) : undefined;
    if (
      !chat ||
      owner?.kind !== "project" ||
      owner.projectId !== projectId
    ) {
      return "not_coordinator_chat";
    }
    const target = await quietReplyTarget(ctx, chat._id);
    if (!target.ok) return target.reason;
    await ctx.db.patch(target.reply._id, { quietReply: true });
    return "quiet";
  },
});

/**
 * A person's message reached the chat while a turn runs: the turn's reply
 * may answer it, so it shows in full again (`instantSend`).
 */
export async function clearOpenQuietReply(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
): Promise<void> {
  const turn = await findOpenTurn(ctx, chatId);
  if (turn?.placeholderMessageId === undefined) return;
  const reply = await ctx.db.get(turn.placeholderMessageId);
  if (reply?.quietReply === true) {
    await ctx.db.patch(reply._id, { quietReply: undefined });
  }
}
