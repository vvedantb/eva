import dayjs from "dayjs";
import relativeTimePlugin from "dayjs/plugin/relativeTime";

dayjs.extend(relativeTimePlugin);

export function relativeTime(ts: number): string {
  return dayjs(ts).fromNow();
}
