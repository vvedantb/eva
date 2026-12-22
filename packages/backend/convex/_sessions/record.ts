import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import type { TaskStatus } from "@eva/shared/taskMeta";

type StoredStatus = NonNullable<Doc<"sessions">["workStatus"]>;

/** Maps a stored status to the one every reader uses (see `storedTaskStatusValidator`). */
export function readTaskStatus(stored: StoredStatus): TaskStatus {
  switch (stored) {
    case "code_review":
    case "business_review":
      return "in_progress";
    case "cancelled":
      return "done";
    default:
      return stored;
  }
}

/** A work session (standalone, project task or Draft): its row with the record fields set. */
export type WorkSession = Doc<"sessions"> & { workStatus: TaskStatus };

type RoleFields = Pick<Doc<"sessions">, "workStatus" | "projectId" | "coordinatorOf">;

/** True for every piece of work: standalone sessions, project sessions and Drafts. */
export function isWorkSession(session: RoleFields): boolean {
  return session.workStatus !== undefined;
}

/** True for a work session in a project. */
export function isProjectSession(session: RoleFields): boolean {
  return session.projectId !== undefined;
}

/** True for a work session outside any project (the Sessions list and Board). */
export function isStandaloneWork(session: RoleFields): boolean {
  return isWorkSession(session) && !isProjectSession(session);
}

/** The project whose coordinator chat this session is. */
export function coordinatorProjectId(session: RoleFields): Id<"projects"> | undefined {
  return session.coordinatorOf;
}

/** The project a session belongs to: a project session's, or the one a coordinator runs. */
export function sessionProjectRef(session: RoleFields): Id<"projects"> | undefined {
  return session.projectId ?? session.coordinatorOf;
}

/** The session as a work session, or null for coordinator, preview and Ave sessions. */
export function asWorkSession(session: Doc<"sessions">): WorkSession | null {
  const { workStatus } = session;
  return workStatus === undefined
    ? null
    : { ...session, workStatus: readTaskStatus(workStatus) };
}

/** The rows that hold a record, as work sessions. */
export function asWorkSessions(sessions: readonly Doc<"sessions">[]): WorkSession[] {
  return sessions.map(asWorkSession).filter((work) => work !== null);
}

/** Reads a work session by id (see `asWorkSession`). */
export async function loadWorkSession(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<WorkSession | null> {
  const session = await db.get(sessionId);
  return session ? asWorkSession(session) : null;
}

/** Reads many work sessions by id, skipping missing ones. */
export async function loadWorkSessions(
  db: DatabaseReader,
  sessionIds: readonly Id<"sessions">[],
): Promise<WorkSession[]> {
  const rows = await Promise.all(sessionIds.map((id) => loadWorkSession(db, id)));
  return rows.filter((row) => row !== null);
}
