import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";

/**
 * The life of one native steer on a queued row (`queuedMessages.steer`):
 * - unset -> requested: the user pressed Steer during a live turn.
 * - requested -> delivering: the daemon's claim took it.
 * - delivering -> deleted: the daemon acked it delivered.
 * - delivering -> unset: the daemon acked it rejected; it runs as a turn.
 * - turn closed: requested -> unset (it runs as the next turn), and
 *   delivering -> deleted.
 *
 * A `delivering` row is already in the daemon's hands, so it counts as sent:
 * the queue never starts it as a turn. When its turn closes before the ack,
 * it is deleted, not reset, so it can never run twice. The cost: a steer the
 * daemon rejects in the same instant its turn ends is dropped.
 */
export type SteerState = Doc<"queuedMessages">["steer"];

export type SteerEvent =
  | "request"
  | "claim"
  | "acked-delivered"
  | "acked-rejected"
  | "turn-closed";

type SteerOutcome =
  | { kind: "set"; steer: SteerState }
  | { kind: "delete" }
  | { kind: "ignore" };

export function nextSteerState(
  current: SteerState,
  event: SteerEvent,
): SteerOutcome {
  switch (event) {
    case "request":
      return current === undefined
        ? { kind: "set", steer: "requested" }
        : { kind: "ignore" };
    case "claim":
      return current === "requested"
        ? { kind: "set", steer: "delivering" }
        : { kind: "ignore" };
    case "acked-delivered":
      return current === "delivering" ? { kind: "delete" } : { kind: "ignore" };
    case "acked-rejected":
      return current === "delivering"
        ? { kind: "set", steer: undefined }
        : { kind: "ignore" };
    case "turn-closed":
      if (current === "delivering") return { kind: "delete" };
      return current === "requested"
        ? { kind: "set", steer: undefined }
        : { kind: "ignore" };
  }
}

/** The queue drain may start this row as a turn. */
export function isSteerRunnable(steer: SteerState): boolean {
  return steer !== "delivering";
}

/** Applies one event to a row. Returns whether the row changed. */
export async function applySteerEvent(
  ctx: MutationCtx,
  row: Doc<"queuedMessages">,
  event: SteerEvent,
): Promise<boolean> {
  const outcome = nextSteerState(row.steer, event);
  if (outcome.kind === "ignore") return false;
  if (outcome.kind === "delete") await ctx.db.delete(row._id);
  else await ctx.db.patch(row._id, { steer: outcome.steer });
  return true;
}

/** A closing turn settles every steer it was carrying. */
export async function settleSteersOnTurnClose(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
): Promise<void> {
  const queue = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("queuedMessages")
      .withIndex("by_parent_and_order", (q) => q.eq("parentId", chatId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const row of queue) {
    await applySteerEvent(ctx, row, "turn-closed");
  }
}
