import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import { syncBoardCounts } from "./boardCounts";

type TaggedTask = Pick<Doc<"sessions">, "repoId" | "workStatus" | "projectId" | "deletedAt" | "tags">;

function boardTags(task: TaggedTask | undefined) {
  if (!task?.workStatus || task.workStatus === "draft" || task.projectId || task.deletedAt !== undefined) return;
  return task.tags;
}

export function repoTaskTags(db: DatabaseReader, repoId: Id<"githubRepos">) {
  return db.query("repoTaskTags").withIndex("by_repo", q => q.eq("repoId", repoId)).unique();
}

function adjust(counts: Map<string, number>, tags: readonly string[], delta: number) {
  for (const tag of new Set(tags)) {
    const uses = (counts.get(tag) ?? 0) + delta;
    if (uses === 0) counts.delete(tag);
    else counts.set(tag, uses);
  }
}

function compactCounts(counts: Map<string, number>) {
  const entries = Array.from(counts, ([tag, uses]) => ({ tag, uses }));
  if (entries.length > 2000 || entries.some(({ uses }) => uses < 1)) return null;
  return JSON.stringify(entries).length <= 64_000 ? entries : null;
}

/** Publish a complete snapshot or leave the reader on the live query. */
export async function seedRepoTaskTags(db: DatabaseWriter, repoId: Id<"githubRepos">, tasks: TaggedTask[]) {
  const counts = new Map<string, number>();
  for (const task of tasks) adjust(counts, boardTags(task) ?? [], 1);
  const entries = compactCounts(counts);
  if (entries) await db.insert("repoTaskTags", { repoId, counts: entries });
}

async function updateCounts(
  db: DatabaseWriter,
  repoId: Id<"githubRepos">,
  removed: readonly string[],
  added: readonly string[],
) {
  const row = await repoTaskTags(db, repoId);
  if (!row) return;
  const counts = new Map(row.counts.map(({ tag, uses }) => [tag, uses]));
  adjust(counts, removed, -1);
  adjust(counts, added, 1);
  const entries = compactCounts(counts);
  if (entries) await db.patch(row._id, { counts: entries });
  else await db.delete(row._id);
}

export async function syncBoardMembership(
  db: DatabaseWriter,
  before: Doc<"sessions"> | undefined,
  after: Doc<"sessions">,
) {
  await Promise.all([syncBoardTags(db, before, after), syncBoardCounts(db, before, after)]);
}

async function syncBoardTags(db: DatabaseWriter, before: TaggedTask | undefined, after: TaggedTask) {
  const previous = boardTags(before);
  const next = boardTags(after);
  if (!previous?.length && !next?.length) return;
  if (before && before.repoId !== after.repoId) {
    if (previous?.length) await updateCounts(db, before.repoId, previous, []);
    if (next?.length) await updateCounts(db, after.repoId, [], next);
    return;
  }
  if (previous === next) return;
  const removed = previous?.filter(tag => !next?.includes(tag)) ?? [];
  const added = next?.filter(tag => !previous?.includes(tag)) ?? [];
  if (removed.length || added.length) await updateCounts(db, after.repoId, removed, added);
}
