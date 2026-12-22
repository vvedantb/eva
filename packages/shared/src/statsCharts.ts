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

export interface UsageChartBucket {
  bucketStart: number;
  model: string;
  costUsd: number;
}

export interface UsageSeries {
  model: string;
  data: number[];
}

/** Spend (USD) per bucket start for each model, largest total first. */
export function buildUsageSeries(buckets: ReadonlyArray<UsageChartBucket>, starts: ReadonlyArray<number>): UsageSeries[] {
  const indexByStart = new Map(starts.map((start, index) => [start, index]));
  const byModel = new Map<string, { data: number[]; total: number }>();
  for (const bucket of buckets) {
    const index = indexByStart.get(bucket.bucketStart);
    if (index === undefined) continue;
    let series = byModel.get(bucket.model);
    if (!series) {
      series = { data: Array.from({ length: starts.length }, () => 0), total: 0 };
      byModel.set(bucket.model, series);
    }
    series.data[index] = (series.data[index] ?? 0) + bucket.costUsd;
    series.total += bucket.costUsd;
  }
  return [...byModel.entries()].sort((a, b) => b[1].total - a[1].total).map(([model, series]) => ({ model, data: series.data }));
}

export type HeatmapDay = { date: string; count: number };

export const HEATMAP_MAX_LEVEL = 4;

/** Each day's level 0–4 against the busiest day, and the total count. */
export function heatmapLevels(data: ReadonlyArray<HeatmapDay>): { days: Array<HeatmapDay & { level: number }>; totalCount: number } {
  let max = 0;
  let totalCount = 0;
  for (const entry of data) {
    if (entry.count > max) max = entry.count;
    totalCount += entry.count;
  }
  const safeMax = max || 1;
  const days = data.map((entry) => ({
    ...entry,
    level: entry.count === 0 ? 0 : Math.min(HEATMAP_MAX_LEVEL, Math.ceil((entry.count / safeMax) * HEATMAP_MAX_LEVEL)),
  }));
  return { days, totalCount };
}

/** Days in a row with activity ending today, and the longest such run. */
export function activityStreaks(data: ReadonlyArray<HeatmapDay>, today = new Date()): { currentStreak: number; longestStreak: number } {
  const countMap = new Map<string, number>();
  for (const entry of data) countMap.set(entry.date, entry.count);
  const cursor = new Date(today);
  cursor.setHours(0, 0, 0, 0);
  let currentStreak = 0;
  while ((countMap.get(cursor.toISOString().slice(0, 10)) ?? 0) > 0) {
    currentStreak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  let longestStreak = 0;
  let streak = 0;
  let prevDate: Date | undefined;
  for (const [dateStr, count] of [...countMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const date = new Date(`${dateStr}T00:00:00`);
    if (count > 0) {
      streak = prevDate && date.getTime() - prevDate.getTime() === 86_400_000 ? streak + 1 : 1;
      if (streak > longestStreak) longestStreak = streak;
    } else {
      streak = 0;
    }
    prevDate = date;
  }
  return { currentStreak, longestStreak };
}
