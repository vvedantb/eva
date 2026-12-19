import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import type { WorkSession } from "../_sessions/record";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";

/** A row read through a work index as a work session; null for a row without a record. */
export function asWorkSession(session: Doc<"sessions">): WorkSession | null {
  const { workStatus } = session;
  return workStatus === undefined ? null : { ...session, workStatus };
}

/** The rows that hold a record, as work sessions. */
export function asWorkSessions(sessions: readonly Doc<"sessions">[]): WorkSession[] {
  return sessions.flatMap((session) => {
    const work = asWorkSession(session);
    return work ? [work] : [];
  });
}

/** Every work session of a project, deleted ones included. */
export async function readProjectWorkSessions(
  db: DatabaseReader,
  projectId: Id<"projects">,
): Promise<WorkSession[]> {
  const rows = await readAllPages((cursor) =>
    pagedReader(db)
      .query("sessions")
      .withIndex("by_project_workStatus_deleted_retries", (q) =>
        q.eq("projectId", projectId),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  return asWorkSessions(rows);
}
