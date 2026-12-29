import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import type { WithoutSystemFields } from "convex/server";

export function isTerminalRunStatus(
  status: Doc<"automationRuns">["status"],
): boolean {
  return status === "success" || status === "error" || status === "cancelled";
}

export function runBadge(db: DatabaseReader, automationId: Id<"automations">) {
  return db.query("automationRunBadges").withIndex("by_automation", q => q.eq("automationId", automationId)).unique();
}

export function latestAutomationRun(db: DatabaseReader, automationId: Id<"automations">) {
  return db.query("automationRuns").withIndex("by_automation", q => q.eq("automationId", automationId)).order("desc").first();
}

export function unreadRun(run: Pick<Doc<"automationRuns">, "acknowledged" | "status">) {
  return !run.acknowledged && (run.status === "success" || run.status === "error");
}

export async function insertAutomationRun(db: DatabaseWriter, run: WithoutSystemFields<Doc<"automationRuns">>) {
  const { automationId } = run;
  const runId = await db.insert("automationRuns", run);
  const badge = await runBadge(db, automationId);
  const unread = unreadRun(run);
  if (badge) await db.patch(badge._id, { runId, unread });
  else await db.insert("automationRunBadges", { automationId, runId, unread });
  return runId;
}

/** A superseded run can finish or be acknowledged after the next run starts. */
export async function updateRunBadge(
  db: DatabaseWriter,
  run: Pick<Doc<"automationRuns">, "_id" | "automationId" | "acknowledged" | "status">,
) {
  const badge = await runBadge(db, run.automationId);
  if (badge?.runId !== run._id) return;
  const unread = unreadRun(run);
  if (badge.unread !== unread) await db.patch(badge._id, { unread });
}
