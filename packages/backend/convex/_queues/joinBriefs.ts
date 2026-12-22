import type { MutationCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { joinCoordinatorBriefs } from "@eva/shared/coordinatorBriefs";

type QueuedMessage = Doc<"queuedMessages">;

function isBrief(row: QueuedMessage): boolean {
  return row.coordinatorLink?.direction === "to_task";
}

function runsAlike(a: QueuedMessage, b: QueuedMessage): boolean {
  return (
    a.userId === b.userId &&
    a.model === b.model &&
    a.providerAccountId === b.providerAccountId
  );
}

/**
 * Takes every coordinator brief that waits behind `first` into the same turn,
 * so a session builds them together instead of one turn and one PR each.
 * System messages in between keep their place. A person's message, or a brief
 * for another model or account, ends the group. Deletes the rows it joins.
 */
export async function takeWaitingBriefs(
  ctx: MutationCtx,
  first: QueuedMessage,
): Promise<QueuedMessage> {
  if (!isBrief(first)) return first;
  const briefs = [first];
  for await (const row of ctx.db
    .query("queuedMessages")
    .withIndex("by_parent_and_order", (q) =>
      q.eq("parentId", first.parentId).gt("order", first.order ?? first.createdAt),
    )) {
    if (isBrief(row)) {
      if (!runsAlike(first, row)) break;
      briefs.push(row);
    } else if (row.systemSender === undefined) break;
  }
  if (briefs.length === 1) return first;
  for (const row of briefs.slice(1)) await ctx.db.delete(row._id);
  const attachments = briefs.flatMap((row) => row.attachmentStorageIds ?? []);
  return {
    ...first,
    content: joinCoordinatorBriefs(briefs.map((row) => row.content)),
    displayContent: joinCoordinatorBriefs(
      briefs.map((row) => row.displayContent ?? row.content),
    ),
    attachmentStorageIds: attachments.length > 0 ? attachments : undefined,
  };
}
