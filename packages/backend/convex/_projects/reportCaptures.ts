import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { LIST_LIMIT } from "../_shared/readLimits";

const REPORTS_SEARCHED = 20;

type Capture = { report: Doc<"messages">; storageId: Id<"_storage">; name: string };

type CaptureMedia = Pick<Doc<"messages">, "mediaStorageIds" | "mediaNames" | "mediaChapters">;

/** The named captures on a task's latest reports in the project chat, newest report first. */
export async function reportCaptures(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<Capture[]> {
  const rows = await db
    .query("messages")
    .withIndex("by_coordinator_session", (q) => q.eq("coordinatorLink.sessionId", sessionId))
    .order("desc")
    .take(REPORTS_SEARCHED);
  return rows.flatMap((report) =>
    report.coordinatorLink?.direction === "to_coordinator"
      ? (report.mediaStorageIds ?? []).flatMap((storageId) => {
          const name = report.mediaNames?.[storageId];
          return name === undefined ? [] : [{ report, storageId, name }];
        })
      : [],
  );
}

/**
 * The captures a reply part names, from the reports of the tasks that worked
 * on its comment. A name used twice means the newest one; reports filed after
 * the turn started are not what the coordinator read. An unknown name is
 * skipped, so that capture stays in the project chat.
 */
export async function findCommentCaptures(
  db: DatabaseReader,
  part: { commentId: Id<"messages">; names: readonly string[]; before: number },
): Promise<Capture[]> {
  if (part.names.length === 0) return [];
  const links = await db
    .query("previewCommentTasks")
    .withIndex("by_comment", (q) => q.eq("commentId", part.commentId))
    .take(LIST_LIMIT);
  const captures = (
    await Promise.all(links.map((link) => reportCaptures(db, link.sessionId)))
  )
    .flat()
    .filter(({ report }) => Math.floor(report._creationTime) <= part.before)
    .sort((a, b) => b.report._creationTime - a.report._creationTime);
  return [...new Set(part.names)].flatMap((name) => {
    const capture = captures.find((candidate) => candidate.name === name);
    return capture ? [capture] : [];
  });
}

export function withCaptures(media: CaptureMedia, captures: readonly Capture[]): CaptureMedia {
  if (captures.length === 0) return {};
  return {
    mediaStorageIds: [
      ...(media.mediaStorageIds ?? []),
      ...captures.map(({ storageId }) => storageId),
    ],
    mediaNames: {
      ...media.mediaNames,
      ...Object.fromEntries(captures.map(({ storageId, name }) => [storageId, name])),
    },
    mediaChapters: {
      ...media.mediaChapters,
      ...Object.fromEntries(
        captures.flatMap(({ report, storageId }) => {
          const chapters = report.mediaChapters?.[storageId];
          return chapters ? [[storageId, chapters]] : [];
        }),
      ),
    },
  };
}

function withoutMoved<T>(
  byId: Record<Id<"_storage">, T> | undefined,
  moved: ReadonlySet<string>,
): Record<Id<"_storage">, T> {
  return Object.fromEntries(Object.entries(byId ?? {}).filter(([id]) => !moved.has(id)));
}

/** Takes captures that now show in a thread off their reports. The report text stays. */
export async function removeFromReports(
  ctx: MutationCtx,
  captures: readonly Capture[],
): Promise<void> {
  const moved = new Set(captures.map(({ storageId }) => storageId));
  const reports = new Map(captures.map(({ report }) => [report._id, report]));
  for (const report of reports.values()) {
    await ctx.db.patch(report._id, {
      mediaStorageIds: (report.mediaStorageIds ?? []).filter((id) => !moved.has(id)),
      mediaNames: withoutMoved(report.mediaNames, moved),
      mediaChapters: withoutMoved(report.mediaChapters, moved),
    });
  }
}
