import type { DatabaseReader } from "../_generated/server";
import type { WorkSession } from "../_sessions/record";

import { taskHasRun } from "./runSummary";

const PREVIEW_ALLOWED_STATUSES = [
  "in_progress",
  "code_review",
  "business_review",
  "done",
] as const;

export async function isPreviewSandboxAllowed(
  db: DatabaseReader,
  session: WorkSession,
): Promise<boolean> {
  if (PREVIEW_ALLOWED_STATUSES.some((status) => status === session.workStatus)) {
    return true;
  }
  return session.workStatus === "todo" && (await taskHasRun(db, session._id));
}

export function previewSandboxNotAllowedError(
  session: Pick<WorkSession, "workStatus">,
): Error {
  return new Error(
    `Task must be running, in code_review, business_review or done status, or have run before, to start sandbox. Current status: ${session.workStatus}`,
  );
}
