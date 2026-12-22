import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { isEvaOwnedPullRequest } from "../_github/evaPrOwnership";
import {
  pagedReader,
  READ_PAGE_SIZE,
  readAllPages,
} from "../_shared/readLimits";

export const backfillEvaPrRecapOrigin = internalMutation({
  args: {},
  returns: v.object({
    scanned: v.number(),
    patched: v.number(),
  }),
  handler: async (ctx) => {
    const docs = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("docs")
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    let scanned = 0;
    let patched = 0;

    for (const doc of docs) {
      if (doc.kind !== "pr-recap") continue;
      if (doc.prRecapOrigin === "eva") continue;
      if (doc.prUrl === undefined) continue;
      scanned++;

      const evaOwned = await isEvaOwnedPullRequest(ctx, doc.prUrl);
      if (!evaOwned) continue;

      await ctx.db.patch(doc._id, { prRecapOrigin: "eva" });
      patched++;
    }

    console.log(
      `[migration] backfillEvaPrRecapOrigin: scanned=${scanned} patched=${patched}`,
    );
    return { scanned, patched };
  },
});
