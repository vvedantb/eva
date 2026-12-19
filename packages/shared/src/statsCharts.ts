import dayjs from "./utils/dates";
import { cacheHitPercent } from "./usageFormat";
import { labelFor } from "./usageLogs";

/** The web `--chart-2` to `--chart-5` series colours; `--chart-1` is the theme accent, used for "Other". */
export const CHART_SERIES_COLORS = ["#38bdf8", "#818cf8", "#a78bfa", "#06b6d4"] as const;

export type UsageBucketSize = "hour" | "day";

export function bucketStartsBetween(startTime: number, endTime: number, bucketMs: number, tzOffsetMs: number): number[] {
  if (endTime <= startTime) return [];
  const first = Math.floor((startTime - tzOffsetMs) / bucketMs) * bucketMs + tzOffsetMs;
  const starts: number[] = [];
  for (let start = first; start < endTime; start += bucketMs) {
    starts.push(start);
  }
  return starts;
}

export function formatBucketLabel(bucketStart: number, bucket: UsageBucketSize): string {
  return dayjs(bucketStart).format(bucket === "hour" ? "HH:mm" : "D MMM");
}

export interface CacheChartBucket {
  bucketStart: number;
  inputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
}

/** Cache hit rate (0–100) per bucket start across all models; null where a bucket had no runs. */
export function buildCacheHitSeries(buckets: ReadonlyArray<CacheChartBucket>, starts: ReadonlyArray<number>): Array<number | null> {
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
            cacheCreationTokens: sum.cacheCreationTokens + bucket.cacheCreationTokens,
          }
        : bucket,
    );
  }
  return starts.map((start) => {
    const bucket = byStart.get(start);
    return bucket ? cacheHitPercent(bucket) : null;
  });
}

export type RunTimelineBucket = {
  date: number;
  runsByType: ReadonlyArray<{ entityType: string; count: number }>;
};

/** One stacked series: `colorIndex` indexes `CHART_SERIES_COLORS`; null is "Other". */
export interface RunSeries {
  label: string;
  colorIndex: number | null;
  data: number[];
}

/** Completed runs per bucket by run type: the four largest types, then the rest as "Other". */
export function runTypeSeries(timeline: ReadonlyArray<RunTimelineBucket>): RunSeries[] {
  const totals = new Map<string, number>();
  for (const bucket of timeline) {
    for (const { entityType, count } of bucket.runsByType) {
      totals.set(entityType, (totals.get(entityType) ?? 0) + count);
    }
  }
  const ranked = [...totals.keys()].sort((a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0));
  const named = ranked.slice(0, CHART_SERIES_COLORS.length);
  const countFor = (bucket: RunTimelineBucket, match: (entityType: string) => boolean) =>
    bucket.runsByType.reduce((sum, entry) => (match(entry.entityType) ? sum + entry.count : sum), 0);
  const series: RunSeries[] = named.map((entityType, index) => ({
    label: labelFor(entityType),
    colorIndex: index,
    data: timeline.map((bucket) => countFor(bucket, (type) => type === entityType)),
  }));
  if (ranked.length > named.length) {
    series.push({
      label: "Other",
      colorIndex: null,
      data: timeline.map((bucket) => countFor(bucket, (type) => !named.includes(type))),
    });
  }
  return series;
}
