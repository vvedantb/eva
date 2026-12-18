import dayjs from "@eva/shared/dates";
import { parseResultEvent, formatCost, formatTokens } from "@/lib/utils/logs";

export { parseResultEvent, formatCost, formatTokens };

export {
  labelFor,
  groupKeyFor,
  usageOf,
  logTotals,
  groupLogsByType,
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
