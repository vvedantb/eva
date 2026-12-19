import { formatCost, formatTokens } from "@/lib/utils/logs";
export {
  bucketStartsBetween,
  buildCacheHitSeries,
  formatBucketLabel,
  type CacheChartBucket,
  type UsageBucketSize,
} from "@eva/shared/statsCharts";

export { formatCost, formatTokens };

export {
  labelFor,
  usageOf,
  logTotals,
  groupRuns,
  type RunGroup,
  type LogCostFields,
  type LogUsage,
  type LogTotals,
} from "@eva/shared/usageLogs";

export interface UsageChartBucket {
  bucketStart: number;
  model: string;
  costUsd: number;
}

export interface UsageSeries {
  model: string;
  data: number[];
}

export function buildUsageSeries(
  buckets: ReadonlyArray<UsageChartBucket>,
  starts: ReadonlyArray<number>,
): UsageSeries[] {
  const indexByStart = new Map(starts.map((start, index) => [start, index]));
  const byModel = new Map<string, { data: number[]; total: number }>();
  for (const bucket of buckets) {
    const index = indexByStart.get(bucket.bucketStart);
    if (index === undefined) continue;
    let series = byModel.get(bucket.model);
    if (!series) {
      series = {
        data: Array.from({ length: starts.length }, () => 0),
        total: 0,
      };
      byModel.set(bucket.model, series);
    }
    series.data[index] = (series.data[index] ?? 0) + bucket.costUsd;
    series.total += bucket.costUsd;
  }
  return Array.from(byModel.entries())
    .sort((a, b) => b[1].total - a[1].total)
    .map(([model, series]) => ({ model, data: series.data }));
}

export { sharePercent } from "@eva/shared/usageFormat";
