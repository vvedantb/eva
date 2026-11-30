import dayjs from "dayjs";

/** "Today" / "Yesterday" for the two freshest entries, dates beyond that. */
export function standupEntryHeading(publishedAt: number): string {
  const published = dayjs(publishedAt);
  if (published.isSame(dayjs(), "day")) return "Today";
  if (published.isSame(dayjs().subtract(1, "day"), "day")) return "Yesterday";
  return published.format("dddd, MMM D, YYYY");
}

/** The entry's publish time beside its heading: "Nov 8, 12:04". */
export function standupEntryTime(publishedAt: number): string {
  return dayjs(publishedAt).format("MMM D, HH:mm");
}

/**
 * Several apps' standups as one newest-first timeline, each entry tagged with
 * its app, for the cross-app Today page on web and phone.
 */
export function mergeStandupTimelines<RepoId, Entry extends { publishedAt: number }>(
  perApp: ReadonlyArray<{ repoId: RepoId; entries: readonly Entry[] }>,
): Array<{ repoId: RepoId; entry: Entry }> {
  return perApp
    .flatMap(({ repoId, entries }) =>
      entries.map((entry) => ({ repoId, entry })),
    )
    .sort((a, b) => b.entry.publishedAt - a.entry.publishedAt);
}
