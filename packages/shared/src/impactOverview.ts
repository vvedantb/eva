import { api, type Id } from "@eva/backend";
import { useQuery } from "convex/react";
import { DAY_MS, impactTimeline, type TimeRange } from "./statsRange";

export function useImpactOverview(repoIds: Id<"githubRepos">[], range: TimeRange, now: number) {
  const args = { repoIds, range, now };
  const stats = useQuery(api.analytics.getImpactStats, args);
  const runs = useQuery(api.analytics.getRunTimeline, args);
  const heatmap = useQuery(api.analytics.getActivityHeatmap, { repoIds, startTime: now - 365 * DAY_MS });
  if (!stats || !runs || !heatmap) return undefined;
  const timeline = runs.map((bucket, i) => ({ ...bucket, prsShipped: stats.prsByBucket[i] }));
  const { timelineStart, bucketSizeMs } = impactTimeline(range, now);
  return { stats, timeline, heatmap, leaderboard: stats.leaderboard, timelineStart, bucketSizeMs };
}
