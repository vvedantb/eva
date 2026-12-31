import { v, type Infer } from "convex/values";
import { tokenizedToDisplayText } from "@eva/shared/mentionText";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import type { ChatEntityId } from "./surfaceAdapters";
import { findOpenTurn } from "./turnStore";
import { linkCommentAnswers } from "../_messages/commentAnswers";

export const steerClaimArgs = {
  acceptSteer: v.optional(v.boolean()),
  steerAcks: v.optional(
    v.array(v.object({ id: v.string(), delivered: v.boolean() })),
  ),
  acksOnly: v.optional(v.boolean()),
};

const steerClaimValidator = v.object(steerClaimArgs);

type SteerHandoff = { id: string; text: string; prompt: string };

export function steerPrompt(
  content: string,
  messageIds: readonly string[] | undefined,
): string {
  if (!messageIds || messageIds.length === 0) return content;
  const names = messageIds.map((id) => `message ${id}`).join(", ");
  return `The person sent this while you were working (${names}):\n\n${content}`;
}

/**
 * Puts steers the agent never picked up back in the queue. A turn that ends
 * while its queue is held (Stop, or an open question) calls this: nothing would
 * hand them over, and a row marked as steering cannot be sent, edited or deleted.
 */
export async function releaseRequestedSteers(
  ctx: MutationCtx,
  chatId: ChatEntityId,
): Promise<void> {
  const chat = await ctx.db.get(chatId);
  if (chat?.steerRequestedAt === undefined) return;
  await ctx.db.patch(chatId, { steerRequestedAt: undefined });
  for (const row of await listQueue(ctx, chatId)) {
    if (row.steer === "requested") {
      await ctx.db.patch(row._id, { steer: undefined });
    }
  }
}

/**
 * Frees every steer of a chat whose sandbox stopped: the agent that took a
 * `delivering` row is gone, so its answer can never come.
 */
export async function releaseAllSteers(
  ctx: MutationCtx,
  chatId: ChatEntityId,
): Promise<void> {
  await ctx.db.patch(chatId, { steerRequestedAt: undefined });
  for (const row of await listQueue(ctx, chatId)) {
    if (row.steer !== undefined) {
      await ctx.db.patch(row._id, { steer: undefined });
    }
  }
}

async function listQueue(
  ctx: MutationCtx,
  chatId: ChatEntityId,
): Promise<Doc<"queuedMessages">[]> {
  return await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("queuedMessages")
      .withIndex("by_parent_and_order", (q) => q.eq("parentId", chatId))
      .order("asc")
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
}

export async function applySteerAcks(
  ctx: MutationCtx,
  entity: { _id: ChatEntityId },
  acks: Infer<typeof steerClaimValidator>["steerAcks"],
): Promise<void> {
  for (const ack of acks ?? []) {
    const id = ctx.db.normalizeId("queuedMessages", ack.id);
    const row = id ? await ctx.db.get(id) : null;
    if (!row || row.parentId !== entity._id || row.steer !== "delivering") {
      continue;
    }
    if (ack.delivered) {
      await ctx.db.delete(row._id);
      const answerId = (await findOpenTurn(ctx, entity._id))?.placeholderMessageId;
      if (answerId !== undefined) {
        await linkCommentAnswers(ctx, row.sentMessageIds ?? [], answerId);
      }
    } else {
      await ctx.db.patch(row._id, { steer: undefined });
    }
  }
}

export async function drainSteers(
  ctx: MutationCtx,
  entity: { _id: ChatEntityId; steerRequestedAt?: number },
  args: Infer<typeof steerClaimValidator>,
): Promise<SteerHandoff[]> {
  await applySteerAcks(ctx, entity, args.steerAcks);
  if (
    entity.steerRequestedAt === undefined ||
    entity.steerRequestedAt > Date.now() ||
    args.acceptSteer !== true
  ) {
    return [];
  }
  await ctx.db.patch(entity._id, { steerRequestedAt: undefined });
  const queued = await listQueue(ctx, entity._id);
  const handoffs: SteerHandoff[] = [];
  const steeredBy = new Set<Id<"users">>();
  for (const row of queued) {
    if (row.steer !== "requested") continue;
    await ctx.db.patch(row._id, { steer: "delivering" });
    steeredBy.add(row.userId);
    handoffs.push({
      id: row._id,
      text:
        row.replyTo === undefined
          ? row.content
          : tokenizedToDisplayText(row.displayContent ?? row.content),
      prompt: steerPrompt(row.content, row.sentMessageIds),
    });
  }
  const turn = steeredBy.size > 0 ? await findOpenTurn(ctx, entity._id) : null;
  if (turn) {
    for (const userId of turn.steeredBy ?? []) steeredBy.add(userId);
    if (turn.askedBy !== undefined) steeredBy.delete(turn.askedBy);
    await ctx.db.patch(turn._id, { steeredBy: [...steeredBy] });
  }
  return handoffs;
}
