import { api, type Id } from "@eva/backend";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { DAY_MS, HOUR_MS, getStartTime, type TimeRange } from "./statsRange";

type Summary = FunctionReturnType<typeof api.usage.summary>;
type Totals = Summary["totals"];

function addTotals(a: Totals, b: Totals): Totals {
  return {
    costUsd: a.costUsd + b.costUsd,
    cacheSavingsUsd: a.cacheSavingsUsd + b.cacheSavingsUsd,
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
    cacheCreationTokens: a.cacheCreationTokens + b.cacheCreationTokens,
    completions: a.completions + b.completions,
    unpricedCompletions: a.unpricedCompletions + b.unpricedCompletions,
  };
}

/** Join adjacent, non-overlapping chart buckets without mutating either subscription. */
export function joinUsage(history: Summary, recent: Summary): Summary {
  if (!history.totals.completions) return recent;
  if (!recent.totals.completions) return history;
  const models = new Map(history.byModel.map(row => [row.model, row]));
  for (const row of recent.byModel) {
    const older = models.get(row.model);
    models.set(row.model, older ? {
      model: row.model,
      provider: older.provider ?? row.provider,
      ...addTotals(older, row),
    } : row);
  }
  return {
    totals: addTotals(history.totals, recent.totals),
    byModel: [...models.values()].sort((a, b) => b.costUsd - a.costUsd),
    buckets: [...history.buckets, ...recent.buckets],
  };
}

export function usageIntervals(range: TimeRange, now: number, tzOffsetMinutes: number) {
  const bucket = range === "24h" ? "hour" as const : "day" as const;
  const bucketMs = bucket === "hour" ? HOUR_MS : DAY_MS;
  const startTime = getStartTime(range, now) ?? 0;
  const endTime = now + bucketMs;
  const shift = tzOffsetMinutes * 60_000;
  const recentStart = Math.max(startTime, Math.floor((now - shift) / bucketMs) * bucketMs + shift);
  return { bucket, bucketMs, startTime, endTime, recentStart, tzOffsetMinutes };
}

/** A new completion invalidates only the recent interval, leaving the history and PR count alone. */
export function useUsageOverview(repoIds: Id<"githubRepos">[], range: TimeRange, now: number) {
  const window = usageIntervals(range, now, new Date().getTimezoneOffset());
  const { bucket, startTime, endTime, recentStart, tzOffsetMinutes } = window;
  const args = { repoIds, bucket, tzOffsetMinutes };
  const history = useQuery(api.usage.summary, { ...args, startTime, endTime: recentStart });
  const recent = useQuery(api.usage.summary, { ...args, startTime: recentStart, endTime });
  const prsMerged = useQuery(api.analytics.countMergedSessionPrs, { repoIds, startTime });
  return { ...window, prsMerged, summary: history && recent ? joinUsage(history, recent) : undefined };
}
