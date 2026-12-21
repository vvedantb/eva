import { v } from "convex/values";
import { browserMetrics, percentiles } from "@eva/shared/performanceMetrics";
import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { authMutation } from "./functions";

const day = 86_400_000;
const allowed = new Set<string>(browserMetrics);

export const collect = authMutation({
  args: {
    compact: v.boolean(),
    native: v.optional(v.union(v.literal("android"), v.literal("ios"))),
    samples: v.array(v.object({ name: v.string(), value: v.number() })),
  },
  returns: v.null(),
  handler: async (ctx, { compact, native, samples }) => {
    if (!samples.length || samples.length > 64 || samples.some(({ name, value }) =>
      !allowed.has(name) || !Number.isFinite(value) || value < 0 || value > 1_000_000_000
    )) throw new Error("Invalid performance sample");
    await ctx.db.insert("performanceSamples", { source: native ?? (compact ? "compact" : "web"), samples });
    return null;
  },
});

export const backend = internalMutation({
  args: {
    name: v.union(v.literal("toolDuration"), v.literal("agentDeltaGap"), v.literal("agentFirstDelta"), v.literal("agentFirstBlock"), v.literal("agentLaunch"), v.literal("sandboxWake"), v.literal("workspacePrepare"), v.literal("gitSync"), v.literal("devLaunch")),
    value: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, sample) => {
    await ctx.db.insert("performanceSamples", { source: "server", samples: [sample] });
    return null;
  },
});

export const summary = internalMutation({
  args: { hours: v.optional(v.number()) },
  handler: async (ctx, { hours = 24 }) => {
    const since = Date.now() - Math.max(1, Math.min(hours, 168)) * 3_600_000;
    const rows = await ctx.db.query("performanceSamples").withIndex("by_creation_time",
      q => q.gte("_creationTime", since)).order("desc").take(1001);
    const values = new Map<string, number[]>();
    for (const row of rows.slice(0, 1000)) {
      for (const { name, value } of row.samples) {
        const key = row.source + "." + name;
        const list = values.get(key) ?? [];
        list.push(value);
        values.set(key, list);
      }
    }
    return {
      truncated: rows.length > 1000,
      metrics: [...values].map(([name, samples]) => ({
        name,
        ...percentiles(samples),
        ...(/\.(interactionUnder100|queryCacheHit|resourceCacheHit)$/.test(name)
          ? { meanPercent: samples.reduce((sum, value) => sum + value, 0) / samples.length }
          : {}),
      })),
    };
  },
});

export const expire = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const rows = await ctx.db.query("performanceSamples").withIndex("by_creation_time",
      q => q.lt("_creationTime", Date.now() - 7 * day)).take(200);
    await Promise.all(rows.map(row => ctx.db.delete(row._id)));
    if (rows.length === 200) await ctx.scheduler.runAfter(0, internal.performanceMetrics.expire, {});
    return null;
  },
});
