import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { deriveLogUsage } from "./usage";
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
  const logId = await db.insert("logs", {
    ...fields,
    projectId,
    createdAt: Date.now(),
    ...deriveLogUsage(rawResultEvent),
  });
  if (rawResultEvent !== undefined) {
    await db.insert("logResultEvents", { logId, rawResultEvent });
  }
  return logId;
}

/** A log's raw result JSON: the side table, else the legacy column. */
export async function readResultEvent(
  db: DatabaseReader,
  entry: Doc<"logs">,
): Promise<string | undefined> {
  const row = await db
    .query("logResultEvents")
    .withIndex("by_log", (q) => q.eq("logId", entry._id))
    .unique();
  return row?.rawResultEvent ?? entry.rawResultEvent;
}

/** Deletes a log and its raw result row. */
export async function deleteLog(db: DatabaseWriter, logId: Id<"logs">) {
  const row = await db
    .query("logResultEvents")
    .withIndex("by_log", (q) => q.eq("logId", logId))
    .unique();
  if (row) await db.delete(row._id);
  await db.delete(logId);
}
