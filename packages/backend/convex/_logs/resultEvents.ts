import { tryParseResultEvent } from "@eva/shared/resultEvent";
import type { DatabaseWriter, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { logUsageFromEvent } from "./usage";
import { addProjectRun, invalidateProjectMeter } from "./projectMeter";
import { projectIdForLog } from "./resolveProjectId";

/**
 * Writes one completion: the small `logs` row (usage columns derived from
 * the raw result, a quick task's project tagged) and, when there is one, the
 * raw JSON in `logResultEvents`.
 */
export async function insertLog(
  db: DatabaseWriter,
  params: {
    entityType: string;
    entityId: string;
    entityTitle: string;
    repoId: Id<"githubRepos">;
    projectId?: Id<"projects">;
    rawResultEvent?: string;
  },
): Promise<Id<"logs">> {
  const { rawResultEvent, ...fields } = params;
  const projectId = fields.projectId ?? (await projectIdForLog(db, fields));
  const event = tryParseResultEvent(rawResultEvent);
  const createdAt = Date.now();
  if (projectId) await addProjectRun(db, projectId, createdAt, event);
  const logId = await db.insert("logs", {
    ...fields,
    projectId,
    createdAt,
    ...logUsageFromEvent(event),
  });
  if (rawResultEvent !== undefined) {
    await db.insert("logResultEvents", { logId, rawResultEvent });
  }
  return logId;
}

/** Deletes a log and its raw result row. */
export async function deleteLog(ctx: MutationCtx, log: Doc<"logs">) {
  const row = await ctx.db
    .query("logResultEvents")
    .withIndex("by_log", (q) => q.eq("logId", log._id))
    .unique();
  if (row) await ctx.db.delete(row._id);
  await ctx.db.delete(log._id);
  if (log.projectId) await invalidateProjectMeter(ctx, log.projectId);
}
