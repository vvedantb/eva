import { CronExpressionParser } from "cron-parser";

export function nextCronDate(utcExpression: string): string | null {
  try {
    const next = CronExpressionParser.parse(utcExpression, { tz: "UTC" }).next().toDate();
    return next.toLocaleString("en-GB", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return null;
  }
}

export function nextCronRunAt(cron: string, timeZone: string, after: number): number | null {
  if (cron.trim().split(/\s+/).length !== 5) return null;
  try {
    return CronExpressionParser.parse(cron, { tz: timeZone, currentDate: new Date(after) }).next().getTime();
  } catch {
    return null;
  }
}

export const CRON_GUIDE_FIELDS = [
  "┌─ minute (0-59)",
  "│ ┌─ hour (0-23)",
  "│ │ ┌─ day of month (1-31)",
  "│ │ │ ┌─ month (1-12)",
  "│ │ │ │ ┌─ day of week (0-6)",
  "* * * * *",
];

export const CRON_GUIDE_SYMBOLS: ReadonlyArray<readonly [string, string]> = [
  ["*", "any value"],
  [",", "list separator"],
  ["-", "range"],
  ["/", "step values"],
  ["0-6", "day of week range"],
  ["SUN-SAT", "day names"],
];
