import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import {
  pagedReader,
  READ_PAGE_SIZE,
  readAllPages,
} from "../_shared/readLimits";

export const backfillQueuedMessageOrder = internalMutation({
  args: {},
  returns: v.object({ patched: v.number() }),
  handler: async (ctx) => {
    let patched = 0;
    const messages = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("queuedMessages")
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    for (const message of messages) {
      if (message.order !== undefined) {
        continue;
      }
      await ctx.db.patch(message._id, { order: message.createdAt });
      patched++;
    }
    console.log(
      `[migration] backfillQueuedMessageOrder: patched ${patched} queued messages`,
    );
    return { patched };
  },
});
