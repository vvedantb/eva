import { boardColumn } from "@eva/shared/taskMeta";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";

type Task = Doc<"sessions">;

function bucket(task: Task | undefined) {
  if (!task?.workStatus || task.workStatus === "draft" || task.projectId ||
      task.deletedAt !== undefined || task.personal !== undefined) return;
  const column = boardColumn({ workStatus: task.workStatus, review: task.review });
  if (task.computerId !== undefined) return column === "done" ? "computerDone" : undefined;
  return column === "in_review" ? undefined : column;
}

export function boardCounts(db: DatabaseReader, repoId: Id<"githubRepos">) {
  return db.query("repoBoardCounts").withIndex("by_repo", q => q.eq("repoId", repoId)).unique();
}

export async function seedBoardCounts(db: DatabaseWriter, repoId: Id<"githubRepos">, tasks: Task[]) {
  const counts = { todo: 0, in_progress: 0, done: 0, computerDone: 0 };
  for (const task of tasks) {
    const column = bucket(task);
    if (column) counts[column]++;
  }
  await db.insert("repoBoardCounts", { repoId, ...counts });
}

export async function syncBoardCounts(db: DatabaseWriter, before: Task | undefined, after: Task) {
  const from = bucket(before);
  const to = bucket(after);
  if (from === to && (!from || before?.repoId === after.repoId)) return;
  const repos = new Set<Id<"githubRepos">>();
  if (from && before) repos.add(before.repoId);
  if (to) repos.add(after.repoId);
  await Promise.all([...repos].map(async repoId => {
    const counts = await boardCounts(db, repoId);
    if (!counts) return;
    const patch: Partial<typeof counts> = {};
    if (from && before?.repoId === repoId) {
      if (counts[from] === 0) return db.delete(counts._id);
      patch[from] = counts[from] - 1;
    }
    if (to && after.repoId === repoId) patch[to] = counts[to] + 1;
    await db.patch(counts._id, patch);
  }));
}
