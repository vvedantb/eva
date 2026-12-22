import dayjs from "dayjs";
import { formatDuration } from "./duration";

export function formatDayLabel(date: number | string | Date): string {
  const at = dayjs(date);
  const now = dayjs();
  if (at.isSame(now, "day")) return "Today";
  if (at.isSame(now.subtract(1, "day"), "day")) return "Yesterday";
  if (at.isSame(now, "week")) return at.format("dddd");
  return at.format("MMMM D, YYYY");
}

export function formatClockTime(date: number | string | Date): string {
  return dayjs(date).format("h:mm A");
}

export function formatMessageMeta(at: number, finishedAt?: number): string {
  return finishedAt ? `${formatClockTime(finishedAt)} · ${formatDuration(at, finishedAt)}` : formatClockTime(at);
}

export function findDayBoundaryIds<Id extends string>(
  messages: ReadonlyArray<{ _id: Id; timestamp: number }>,
): Set<Id> {
  const boundaries = new Set<Id>();
  let previousDay: string | undefined;
  for (const message of messages) {
    const day = new Date(message.timestamp).toDateString();
    if (day !== previousDay) boundaries.add(message._id);
    previousDay = day;
  }
  return boundaries;
}
