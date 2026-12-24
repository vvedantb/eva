import type { Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { asWorkSessions, type WorkSession } from "../_sessions/record";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";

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
