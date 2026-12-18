import type { Id } from "../_generated/dataModel";

export const AUTOMATION_RUN_STREAM_PREFIX = "automation-run-";
export const PR_RECAP_STREAM_PREFIX = "pr-recap:";

export function automationRunStreamingEntityId(
  runId: Id<"automationRuns">,
): string {
  return `${AUTOMATION_RUN_STREAM_PREFIX}${String(runId)}`;
}

export function prRecapStreamingEntityId(docId: Id<"docs">): string {
  return `${PR_RECAP_STREAM_PREFIX}${String(docId)}`;
}
