import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalMutation } from "../_generated/server";

const RETENTION_MS = 7 * 24 * 60 * 60_000;
const PURGE_BATCH = 500;

/**
 * Claims a GitHub delivery by its `X-GitHub-Delivery` id. GitHub keeps the id
 * when it sends a delivery again, so a false result means it was handled.
 */
export const claim = internalMutation({
  args: { deliveryId: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("githubWebhookDeliveries")
      .withIndex("by_delivery_id", (q) => q.eq("deliveryId", args.deliveryId))
      .first();
    if (existing) return false;
    await ctx.db.insert("githubWebhookDeliveries", args);
    return true;
  },
});

/** Gives up a claim whose handling failed, so a redelivery can run it. */
export const release = internalMutation({
  args: { deliveryId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const claimed = await ctx.db
      .query("githubWebhookDeliveries")
      .withIndex("by_delivery_id", (q) => q.eq("deliveryId", args.deliveryId))
      .first();
    if (claimed) await ctx.db.delete(claimed._id);
    return null;
  },
});

export const purgeExpired = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const expired = await ctx.db
      .query("githubWebhookDeliveries")
      .withIndex("by_creation_time", (q) =>
        q.lt("_creationTime", Date.now() - RETENTION_MS),
      )
      .take(PURGE_BATCH);
    await Promise.all(expired.map((row) => ctx.db.delete(row._id)));
    if (expired.length === PURGE_BATCH) {
      await ctx.scheduler.runAfter(
        0,
        internal._github.webhookDeliveries.purgeExpired,
        {},
      );
    }
    return null;
  },
});
