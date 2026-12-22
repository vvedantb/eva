import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

export async function reclaimQueuedAttachments(
  ctx: MutationCtx,
  queuedMessage: Pick<Doc<"queuedMessages"> | Doc<"messages">, "attachmentStorageIds">,
): Promise<void> {
  for (const storageId of queuedMessage.attachmentStorageIds ?? []) {
    await ctx.storage.delete(storageId);
  }
}
