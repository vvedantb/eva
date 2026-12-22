import type { Doc } from "../_generated/dataModel";

export function isTerminalRunStatus(
  status: Doc<"automationRuns">["status"],
): boolean {
  return status === "success" || status === "error" || status === "cancelled";
}
