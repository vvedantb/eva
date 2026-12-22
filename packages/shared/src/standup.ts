import dayjs from "dayjs";

export function standupEntryHeading(publishedAt: number): string {
  const published = dayjs(publishedAt);
  if (published.isSame(dayjs(), "day")) return "Today";
  if (published.isSame(dayjs().subtract(1, "day"), "day")) return "Yesterday";
  return published.format("dddd, MMM D, YYYY");
}

export function standupEntryTime(publishedAt: number): string {
  return dayjs(publishedAt).format("MMM D, HH:mm");
}
