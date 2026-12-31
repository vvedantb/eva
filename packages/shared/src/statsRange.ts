export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;

export const TIME_RANGES = ["24h", "7d", "30d", "90d", "all"] as const;

export type TimeRange = (typeof TIME_RANGES)[number];

export const TIME_RANGE_LABELS: Record<TimeRange, string> = {
  "24h": "Last 24 hours",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  all: "All time",
};

const RANGE_MS = {
  "24h": 24 * HOUR_MS,
  "7d": 7 * DAY_MS,
  "30d": 30 * DAY_MS,
  "90d": 90 * DAY_MS,
} as const;

export function isTimeRange(value: string): value is TimeRange {
  const ranges: ReadonlyArray<string> = TIME_RANGES;
  return ranges.includes(value);
}

export function getStartTime(
  range: TimeRange,
  now: number,
): number | undefined {
  if (range === "all") return undefined;
  return now - RANGE_MS[range];
}

export function getPreviousStartTime(
  range: TimeRange,
  now: number,
): number | undefined {
  const start = getStartTime(range, now);
  return start === undefined ? undefined : start - (now - start);
}

export function getBucketSize(range: TimeRange): number {
  if (range === "24h") return HOUR_MS;
  return range === "7d" || range === "30d" ? DAY_MS : 7 * DAY_MS;
}

export function impactTimeline(range: TimeRange, now: number) {
  const timelineStart = getStartTime(range, now) ?? now - 90 * DAY_MS;
  const bucketSizeMs = getBucketSize(range);
  return { timelineStart, bucketSizeMs, length: Math.floor((now - timelineStart) / bucketSizeMs) + 1 };
}

export function trendPercent(current: number, previous: number): number | null {
  if (previous === 0 && current === 0) return null;
  if (previous > 0) return Math.round(((current - previous) / previous) * 100);
  return current > 0 ? 100 : 0;
}

export function sessionPrRate(totalSessions: number, sessionsWithPr: number): number {
  return totalSessions > 0 ? Math.round((sessionsWithPr / totalSessions) * 100) : 0;
}

export const HOURS_SAVED_PER_TASK = 2;
