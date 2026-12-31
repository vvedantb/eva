import { isSomeoneElsesComputerChat, isSomeoneElsesPersonal } from "@eva/shared/boardAction";
import { reopenProject } from "../_projects/completion";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { SANDBOX_DELETE_GRACE_MS } from "../_sandbox/deleteGrace";
import { syncSessionWorkArchive } from "./sessionTask";
import { coordinatorProjectId, isStandaloneWork } from "./record";

type ArchiveFields = Pick<Doc<"sessions">, "archive">;

export function isSessionArchived(session: ArchiveFields): boolean {
  return session.archive !== undefined;
}

export function sessionDeleteAfter(session: ArchiveFields): number | undefined {
  return session.archive?.sandboxDeleteAfter;
}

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
    archive: { archivedAt, sandboxDeleteAfter, sandboxDeletedAt: session.archive?.sandboxDeletedAt },
    updatedAt: now,
  });
  await syncSessionWorkArchive(ctx, session._id, true);
  if (sandboxDeleteAfter === undefined) return;
  await ctx.scheduler.runAfter(
    SANDBOX_DELETE_GRACE_MS,
    internal.sandboxCleanup.maybeDeleteSessionSandbox,
    { sessionId: session._id },
  );
}

export async function unarchiveSession(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  options: { touch: boolean },
): Promise<void> {
  await ctx.db.patch(sessionId, {
    archive: undefined,
    ...(options.touch ? { updatedAt: Date.now() } : {}),
  });
  await syncSessionWorkArchive(ctx, sessionId, false);
}

export async function reopenDoneSession(
  ctx: MutationCtx,
  session: Doc<"sessions">,
): Promise<Doc<"sessions">> {
  if (!isSessionArchived(session) || !(await reopensOnMessage(ctx.db, session))) {
    return session;
  }
  const projectId = coordinatorProjectId(session);
  if (projectId !== undefined) await reopenProject(ctx, projectId);
  await unarchiveSession(ctx, session._id, { touch: true });
  return { ...session, archive: undefined };
}

async function reopensOnMessage(
  db: DatabaseReader,
  session: Doc<"sessions">,
): Promise<boolean> {
  if (isStandaloneWork(session)) return true;
  const projectId = coordinatorProjectId(session);
  if (projectId === undefined) return false;
  const project = await db.get(projectId);
  return project?.archivedAt === undefined && project?.completedAt !== undefined;
}

/** Deletes the sandbox of a deleted or done chat with its files. The chat itself stays. */
export async function deleteSessionSandbox(
  ctx: MutationCtx,
  { _id, sandboxId, repoId, archive }: Doc<"sessions">,
  delayMs = 0,
): Promise<void> {
  if (!sandboxId) return;
  await ctx.scheduler.runAfter(delayMs, internal.sandbox.deleteSandbox, { sandboxId, repoId });
  await ctx.db.patch(_id, {
    sandboxId: undefined,
    archive: archive && { archivedAt: archive.archivedAt, sandboxDeletedAt: Date.now() },
  });
}

/**
 * A repo's standalone work sessions, live or archived (the Sessions list),
 * newest first when `newest` is set. Rows outside any project include
 * coordinator, preview and Ave sessions and saved Drafts, which are skipped,
 * as are personal sessions of anyone but `viewerId`.
 */
export async function listRepoSessionsByArchive(
  db: DatabaseReader,
  repoId: Id<"githubRepos">,
  viewerId: Id<"users">,
  archived: boolean,
  newest?: number,
): Promise<Doc<"sessions">[]> {
  const query = (reader: DatabaseReader) =>
    reader
      .query("sessions")
      .withIndex("by_repo_project_deleted_archived", (q) => {
        const notDeleted = q
          .eq("repoId", repoId)
          .eq("projectId", undefined)
          .eq("deletedAt", undefined);
        return archived
          ? notDeleted.gte("archive.archivedAt", 0)
          : notDeleted.eq("archive.archivedAt", undefined);
      });
  const listed = (session: Doc<"sessions">) =>
    isStandaloneWork(session) &&
    session.workStatus !== "draft" &&
    !isSomeoneElsesPersonal(session, viewerId);
  if (newest === undefined) {
    return (await query(db).collect()).filter(listed);
  }
  const rows: Doc<"sessions">[] = [];
  for await (const session of query(db).order("desc")) {
    if (!listed(session)) continue;
    rows.push(session);
    if (rows.length >= newest) break;
  }
  return rows;
}

/** Mine, shared plus mine, or everyone's work. Chats on teammates' computers always stay private. */
export type SessionListReach = "mine" | "viewer" | "everyone";

export function isOutsideReach(
  session: Doc<"sessions">,
  viewerId: Id<"users">,
  reach: SessionListReach,
): boolean {
  if (reach === "everyone") return isSomeoneElsesComputerChat(session, viewerId);
  if (reach === "mine" && (session.createdBy ?? session.userId) !== viewerId) return true;
  return isSomeoneElsesPersonal(session, viewerId);
}

/** Read only work that belongs in the live Sessions list, including unarchived Done rows. */
export async function listStartedSessions(
  db: DatabaseReader,
  repoId: Id<"githubRepos">,
  viewerId: Id<"users">,
  reach: SessionListReach,
) {
  const groups = await Promise.all(
    (["in_progress", "done"] as const).flatMap((status) =>
      ([undefined, true] as const).flatMap((personal) => {
        const ownOnly = reach === "mine" || (reach === "viewer" && personal);
        const owners = ownOnly ? (["created", "legacy"] as const) : (["all"] as const);
        return owners.map((owner) => db.query("sessions")
          .withIndex("by_live_work", (q) => {
            const live = q.eq("repoId", repoId)
              .eq("projectId", undefined)
              .eq("deletedAt", undefined)
              .eq("archive.archivedAt", undefined)
              .eq("workStatus", status)
              .eq("personal", personal);
            if (owner === "all") return live;
            return owner === "created"
              ? live.eq("createdBy", viewerId)
              : live.eq("createdBy", undefined).eq("userId", viewerId);
          })
          // oxlint-disable-next-line vvedantb/convex-no-collect-in-query -- the index keeps only live rows of one repo and status, and a cap would hide sessions from the list
          .collect());
      }),
    ),
  );
  return groups.flat().filter((session) => !isOutsideReach(session, viewerId, reach));
}
