import { parseResultEvent, type ParsedResultEvent } from "@eva/shared/resultEvent";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter, MutationCtx } from "../_generated/server";
import { contextReading, meterFromLogs } from "./contextUsage";

export function projectMeter(db: DatabaseReader, projectId: Id<"projects">) {
  return db.query("projectRunMeters").withIndex("by_project", q => q.eq("projectId", projectId)).unique();
}

/** Update before inserting the log, so a missing meter can distinguish a new project from unseeded history. */
export async function addProjectRun(
  db: DatabaseWriter,
  projectId: Id<"projects">,
  createdAt: number,
  event: ParsedResultEvent | null,
) {
  const meter = await projectMeter(db, projectId);
  const totalUSD = (meter?.totalUSD ?? 0) + (event?.costUsd ?? 0);
  const knownModel = event !== null && event.model !== "-";
  if (meter) {
    const newer = knownModel === meter.knownModel ? createdAt >= meter.latestAt : knownModel;
    if (!newer) {
      if (totalUSD !== meter.totalUSD) await db.patch(meter._id, { totalUSD });
      return;
    }
  } else {
    const previous = await db.query("logs").withIndex("by_project", q => q.eq("projectId", projectId)).first();
    if (previous) return;
  }
  const data = {
    projectId, totalUSD, latestAt: createdAt, knownModel,
    reading: contextReading(event ?? parseResultEvent(undefined)),
  };
  if (meter) await db.replace(meter._id, data);
  else await db.insert("projectRunMeters", data);
}

/** A move or deletion can change both the newest model and the total. Readers use the live logs until rebuilt. */
export async function invalidateProjectMeter(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  change: "remove" | "add" = "remove",
) {
  const meter = await projectMeter(ctx.db, projectId);
  if (meter) await ctx.db.delete(meter._id);
  else if (change !== "add") return;
  await ctx.scheduler.runAfter(0, internal.migrations.rebuildProjectMeter, { projectId });
}

export async function seedProjectMeter(db: DatabaseWriter, projectId: Id<"projects">) {
  if (await projectMeter(db, projectId)) return;
  const { page, isDone } = await db.query("logs")
    .withIndex("by_project", q => q.eq("projectId", projectId))
    .order("desc")
    .paginate({ cursor: null, numItems: 8000, maximumBytesRead: 6_000_000 });
  if (!isDone) return;
  const meter = await meterFromLogs(db, page);
  if (meter) await db.insert("projectRunMeters", { projectId, ...meter });
}
