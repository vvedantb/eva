import type { Doc } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";

import { taskHasRun } from "./runSummary";

const PREVIEW_ALLOWED_STATUSES = [
  "in_progress",
  "code_review",
  "business_review",
  "done",
] as const;

export async function isPreviewSandboxAllowed(
  db: DatabaseReader,
  task: Doc<"agentTasks">,
): Promise<boolean> {
  if (PREVIEW_ALLOWED_STATUSES.some((status) => status === task.status)) {
    return true;
  }
  return task.status === "todo" && (await taskHasRun(db, task._id));
}

export function previewSandboxNotAllowedError(
  task: Pick<Doc<"agentTasks">, "status">,
): Error {
  return new Error(
    `Task must be running, in code_review, business_review or done status, or have run before, to start sandbox. Current status: ${task.status}`,
  );
}
