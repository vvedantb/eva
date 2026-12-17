import { v, type Infer } from "convex/values";
import type { MutationCtx } from "../_generated/server";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import type { ChatEntityId } from "./surfaceAdapters";

/** Steer args every chat daemon claim accepts. */
export const steerClaimArgs = {
  acceptSteer: v.optional(v.boolean()),
  steerAcks: v.optional(
    v.array(v.object({ id: v.string(), delivered: v.boolean() })),
  ),
};

const steerClaimValidator = v.object(steerClaimArgs);

/** `text` shows in the activity timeline; `prompt` is what the agent gets. */
type SteerHandoff = { id: string; text: string; prompt: string };

/**
 * The text a steer injects into a live turn. It names the sent bubbles it
 * stands for, in the turn header's form, so a coordinator can answer each
 * in its own reply part.
 */
export function steerPrompt(
  content: string,
  messageIds: readonly string[] | undefined,
): string {
  if (!messageIds || messageIds.length === 0) return content;
  const names = messageIds.map((id) => `message ${id}`).join(", ");
  return `The person sent this while you were working (${names}):\n\n${content}`;
}

/**
 * The steer half of every daemon claim: applies the daemon's acks, then hands
 * over waiting steers when the daemon can take them. Reads the queue only when
 * `steerRequestedAt` is set or acks arrive, so the 50ms poll stays one read.
 * A `steerRequestedAt` in the future waits for more instant sends to group.
 */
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
    if (ack.delivered) await ctx.db.delete(row._id);
    else await ctx.db.patch(row._id, { steer: undefined });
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
      text: row.content,
      prompt: steerPrompt(row.content, row.sentMessageIds),
    });
  }
  return handoffs;
}
