import { reopenProject } from "../_projects/completion";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { SANDBOX_DELETE_GRACE_MS } from "../_sandbox/vercelSnapshotOptions";
import { syncSessionTaskArchive } from "./sessionTask";
import { sessionRecordTaskId } from "./owner";

type ArchiveFields = Pick<Doc<"sessions">, "archive">;

export function isSessionArchived(session: ArchiveFields): boolean {
  return session.archive !== undefined;
}

/** Earliest time the archived session's sandbox may be deleted. */
export function sessionDeleteAfter(session: ArchiveFields): number | undefined {
  return session.archive?.sandboxDeleteAfter;
}

/**
 * Archives the session and, when it holds a sandbox, schedules that sandbox's
 * delete after the 48h grace. Re-archiving keeps the first `archivedAt` and
 * restarts the grace. Duplicate schedules are harmless: the delete re-checks
 * at fire time. Stopping the sandbox is the caller's job.
 */
export async function archiveSession(
  ctx: MutationCtx,
  session: Doc<"sessions">,
): Promise<void> {
  const now = Date.now();
  const sandboxDeleteAfter = session.sandboxId
    ? now + SANDBOX_DELETE_GRACE_MS
    : undefined;
  const archivedAt = session.archive?.archivedAt ?? now;
  await ctx.db.patch(session._id, {
    archive: { archivedAt, sandboxDeleteAfter },
    updatedAt: now,
  });
  await syncSessionTaskArchive(ctx, session, archivedAt);
  if (sandboxDeleteAfter === undefined) return;
  await ctx.scheduler.runAfter(
    SANDBOX_DELETE_GRACE_MS,
    internal.sandboxCleanup.maybeDeleteSessionSandbox,
    { sessionId: session._id },
  );
}

/**
 * Returns the session to the live list. Clearing the archive also cancels a
 * pending sandbox delete: `maybeDeleteSessionSandbox` skips live sessions.
 * `touch` moves it to the top of the list (PR reopened); a manual unarchive
 * keeps its place.
 */
export async function unarchiveSession(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  options: { touch: boolean },
): Promise<void> {
  await ctx.db.patch(sessionId, {
    archive: undefined,
    ...(options.touch ? { updatedAt: Date.now() } : {}),
  });
  const session = await ctx.db.get(sessionId);
  if (session) await syncSessionTaskArchive(ctx, session, undefined);
}

/**
 * A message to a done session reopens it: it is live again and moves to the
 * top of the list. A standalone session's task record goes back to In
 * progress or Code review; a Done project's coordinator session reopens its
 * project (`reopenProject`). Other sessions are returned as they are.
 */
export async function reopenDoneSession(
  ctx: MutationCtx,
  session: Doc<"sessions">,
): Promise<Doc<"sessions">> {
  if (!isSessionArchived(session) || !(await reopensOnMessage(ctx.db, session))) {
    return session;
  }
  if (session.owner.kind === "project") {
    await reopenProject(ctx, session.owner.projectId);
  }
  await unarchiveSession(ctx, session._id, { touch: true });
  return { ...session, archive: undefined };
}

async function reopensOnMessage(
  db: DatabaseReader,
  session: Pick<Doc<"sessions">, "owner">,
): Promise<boolean> {
  if (session.owner.kind === "standalone") return true;
  if (session.owner.kind !== "project") return false;
  const project = await db.get(session.owner.projectId);
  return project?.archivedAt === undefined && project?.completedAt !== undefined;
}

/**
 * Records that the archived session's sandbox was deleted: the sandbox id and
 * the pending delete time go together. The session stays archived.
 */
export async function clearDeletedSessionSandbox(
  ctx: MutationCtx,
  session: Doc<"sessions">,
): Promise<void> {
  const { archive } = session;
  await ctx.db.patch(session._id, {
    sandboxId: undefined,
    archive: archive && { archivedAt: archive.archivedAt },
  });
}

/**
 * A repo's non-deleted listed sessions, live or archived: the standalone
 * ones (a quick task is one). A project's sessions, including one moved in
 * by "Add to project", list under the project instead. `newest` reads only
 * that many, newest first (archived: most recently archived).
 */
export async function listRepoSessionsByArchive(
  db: DatabaseReader,
  repoId: Id<"githubRepos">,
  archived: boolean,
  newest?: number,
): Promise<Doc<"sessions">[]> {
  const query = db
    .query("sessions")
    .withIndex("by_repo_owner_deleted_and_archived_at", (q) => {
      const notDeleted = q
        .eq("repoId", repoId)
        .eq("owner.kind", "standalone")
        .eq("deletedAt", undefined);
      return archived
        ? notDeleted.gte("archive.archivedAt", 0)
        : notDeleted.eq("archive.archivedAt", undefined);
    });
  return newest === undefined
    ? await query.collect()
    : await query.order("desc").take(newest);
}

/**
 * The listed sessions whose work has started: a task record in To do (a quick
 * task not run yet) shows on the Board only.
 */
export async function filterStartedSessions(
  db: DatabaseReader,
  sessions: Doc<"sessions">[],
): Promise<Doc<"sessions">[]> {
  const records = await Promise.all(
    sessions.map((session) => {
      const taskId = sessionRecordTaskId(session);
      return taskId === undefined ? null : db.get(taskId);
    }),
  );
  return sessions.filter((_, index) => {
    const status = records[index]?.status;
    return status !== "todo" && status !== "draft";
  });
}
