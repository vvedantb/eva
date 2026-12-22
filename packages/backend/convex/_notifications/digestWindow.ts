const DIGEST_HOUR_UTC = 8;
export const DIGEST_CRON = `0 ${DIGEST_HOUR_UTC} * * 1-5`;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const WEEKEND_DAYS: ReadonlySet<number> = new Set([6, 0]);

export function digestWindowStart(now: number): number {
  let start = Math.floor(now / DAY_MS) * DAY_MS + DIGEST_HOUR_UTC * HOUR_MS;
  if (start > now) start -= DAY_MS;
  do {
    start -= DAY_MS;
  } while (WEEKEND_DAYS.has(new Date(start).getUTCDay()));
  return start;
}
