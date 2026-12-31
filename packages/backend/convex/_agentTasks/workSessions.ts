import { WORK_STATUSES } from "@eva/shared/taskMeta";
import type { Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { asWorkSessions, type WorkSession } from "../_sessions/record";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";

/** Read only the requested side of the archive, retaining the index's status order. */
export async function readProjectWorkSessions(
  db: DatabaseReader,
  projectId: Id<"projects">,
  deleted: boolean | "all",
): Promise<WorkSession[]> {
  const groups = await Promise.all([...WORK_STATUSES].sort().map(status =>
    readAllPages(cursor =>
      pagedReader(db)
        .query("sessions")
        .withIndex("by_project_workStatus_deleted_retries", q => {
          const tasks = q.eq("projectId", projectId).eq("workStatus", status);
          if (deleted === "all") return tasks;
          return deleted ? tasks.gt("deletedAt", undefined) : tasks.eq("deletedAt", undefined);
        })
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
  ));
  return asWorkSessions(groups.flat());
}
