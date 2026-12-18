import { formatCompactRelativeTime } from "@vvedantb/ui/time";
import dayjs from "./dayjs";

export const EXACT_DATETIME_FORMAT = "DD/MM/YYYY HH:mm";

export function formatExactDateTime(date: number | string | Date): string {
  return dayjs(date).format(EXACT_DATETIME_FORMAT);
}

export { formatClockTime, formatDayLabel } from "./dayLabel";

export function compactRelativeTime(date: number | string | Date): string {
  return formatCompactRelativeTime(date, { calendar: true });
}

export default dayjs;
