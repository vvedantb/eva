import type { DatabaseReader } from "../_generated/server";
import type { WorkSession } from "../_sessions/record";

import { taskHasRun } from "./runSummary";

export async function isPreviewSandboxAllowed(
  db: DatabaseReader,
  session: WorkSession,
): Promise<boolean> {
  switch (session.workStatus) {
    case "in_progress":
    case "done":
      return true;
    case "todo":
      return await taskHasRun(db, session._id);
    case "draft":
      return false;
  }
}

export function previewSandboxNotAllowedError(
  session: Pick<WorkSession, "workStatus">,
): Error {
  return new Error(
    `A session must have started before its sandbox can.  Current status: ${session.workStatus}`,
  );
}
