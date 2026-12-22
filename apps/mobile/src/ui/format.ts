import { formatCompactRelativeTime } from "@vvedantb/native-ui/primitives";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";

dayjs.extend(relativeTime);

export function timeAgo(timestamp: number): string {
  return formatCompactRelativeTime(timestamp, { calendar: true });
}

export function fromNow(timestamp: number): string {
  return dayjs(timestamp).fromNow();
}

export function displayTitle(title: string): string {
  return title.trim() || "Untitled";
}
