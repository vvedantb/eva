import { v, type Infer } from "convex/values";
import { tokenizedToDisplayText } from "@eva/shared/mentionText";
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

export async function drainSteers(
  ctx: MutationCtx,
  entity: { _id: ChatEntityId; steerRequestedAt?: number },
  args: Infer<typeof steerClaimValidator>,
): Promise<SteerHandoff[]> {
  for (const ack of args.steerAcks ?? []) {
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
  if (
    entity.steerRequestedAt === undefined ||
    entity.steerRequestedAt > Date.now() ||
    args.acceptSteer !== true
  ) {
    return [];
  }
  await ctx.db.patch(entity._id, { steerRequestedAt: undefined });
  const queued = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("queuedMessages")
      .withIndex("by_parent_and_order", (q) => q.eq("parentId", entity._id))
      .order("asc")
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  const handoffs: SteerHandoff[] = [];
  for (const row of queued) {
    if (row.steer !== "requested") continue;
    await ctx.db.patch(row._id, { steer: "delivering" });
    handoffs.push({
      id: row._id,
      text:
        row.replyTo === undefined
          ? row.content
          : tokenizedToDisplayText(row.displayContent ?? row.content),
      prompt: steerPrompt(row.content, row.sentMessageIds),
    });
  }
  return handoffs;
}
