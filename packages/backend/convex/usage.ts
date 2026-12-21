import { v } from "convex/values";
import { accessibleRepoIds, authQuery } from "./functions";
import { pagedReader, readAllPages, READ_PAGE_SIZE } from "./_shared/readLimits";
import {
  DAY_MS,
  HOUR_MS,
  summariseUsage,
} from "./_logs/usageSummary";

const usageTotalsFields = {
  costUsd: v.number(),
  cacheSavingsUsd: v.number(),
  inputTokens: v.number(),
  outputTokens: v.number(),
  cacheReadTokens: v.number(),
  cacheCreationTokens: v.number(),
  completions: v.number(),
  unpricedCompletions: v.number(),
};

const emptySummary = {
  totals: {
    costUsd: 0,
    cacheSavingsUsd: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    completions: 0,
    unpricedCompletions: 0,
  },
  byModel: [],
  buckets: [],
};

/**
 * Spend and token usage for one or more repos over `[startTime, endTime)`, aggregated
 * from the denormalised usage columns only. The client passes both bounds
 * (quantised) so the query never reads the clock; `tzOffsetMinutes` follows
 * `Date.prototype.getTimezoneOffset` so buckets align to the user's local
 * day or hour.
 */
export const summary = authQuery({
  args: {
    repoIds: v.array(v.id("githubRepos")),
    startTime: v.number(),
    endTime: v.number(),
    bucket: v.union(v.literal("hour"), v.literal("day")),
    tzOffsetMinutes: v.optional(v.number()),
  },
  returns: v.object({
    totals: v.object(usageTotalsFields),
    byModel: v.array(
      v.object({
        model: v.string(),
        provider: v.optional(v.string()),
        ...usageTotalsFields,
      }),
    ),
    buckets: v.array(
      v.object({
        bucketStart: v.number(),
        model: v.string(),
        costUsd: v.number(),
        completions: v.number(),
        inputTokens: v.number(),
        outputTokens: v.number(),
        cacheReadTokens: v.number(),
        cacheCreationTokens: v.number(),
      }),
    ),
  }),
  handler: async (ctx, args) => {
    const repoIds = await accessibleRepoIds(ctx.db, args.repoIds, ctx.userId);
    if (repoIds.length === 0) return emptySummary;

    const perRepo = await Promise.all(
      repoIds.map((repoId) =>
        readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("logs")
            .withIndex("by_repo_and_created", (q) =>
              q
                .eq("repoId", repoId)
                .gte("createdAt", args.startTime)
                .lt("createdAt", args.endTime),
            )
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        ),
      ),
    );

    return summariseUsage(perRepo.flat(), {
      bucketMs: args.bucket === "hour" ? HOUR_MS : DAY_MS,
      tzOffsetMs: (args.tzOffsetMinutes ?? 0) * 60_000,
    });
  },
});
