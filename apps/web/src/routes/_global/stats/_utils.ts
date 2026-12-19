import dayjs from "@eva/shared/dates";
import { formatCost, formatTokens } from "@/lib/utils/logs";
import { cacheHitPercent } from "@eva/shared/usageFormat";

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

export type UsageBucketSize = "hour" | "day";

export function bucketStartsBetween(
  startTime: number,
  endTime: number,
  bucketMs: number,
  tzOffsetMs: number,
): number[] {
  if (endTime <= startTime) return [];
  const first =
    Math.floor((startTime - tzOffsetMs) / bucketMs) * bucketMs + tzOffsetMs;
  const starts: number[] = [];
  for (let start = first; start < endTime; start += bucketMs) {
    starts.push(start);
  }
  return starts;
}

export interface UsageChartBucket {
  bucketStart: number;
  model: string;
  costUsd: number;
}

export interface CacheChartBucket {
  bucketStart: number;
  inputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
}

export function buildCacheHitSeries(
  buckets: ReadonlyArray<CacheChartBucket>,
  starts: ReadonlyArray<number>,
): Array<number | null> {
  const byStart = new Map<number, CacheChartBucket>();
  for (const bucket of buckets) {
    const sum = byStart.get(bucket.bucketStart);
    byStart.set(
      bucket.bucketStart,
      sum
        ? {
            bucketStart: bucket.bucketStart,
            inputTokens: sum.inputTokens + bucket.inputTokens,
            cacheReadTokens: sum.cacheReadTokens + bucket.cacheReadTokens,
            cacheCreationTokens:
              sum.cacheCreationTokens + bucket.cacheCreationTokens,
          }
        : bucket,
    );
  }
  return starts.map((start) => {
    const bucket = byStart.get(start);
    return bucket ? cacheHitPercent(bucket) : null;
  });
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

export function formatBucketLabel(
  bucketStart: number,
  bucket: UsageBucketSize,
): string {
  return dayjs(bucketStart).format(bucket === "hour" ? "HH:mm" : "D MMM");
}

export { sharePercent } from "@eva/shared/usageFormat";
