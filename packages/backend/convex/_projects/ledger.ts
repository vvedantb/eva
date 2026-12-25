import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { formatInTimeZone } from "@eva/shared/timeZone";
import { authQuery, hasRepoAccess } from "../functions";
import {
  LIST_LIMIT,
  pagedReader,
  READ_PAGE_SIZE,
  readAllPages,
} from "../_shared/readLimits";
import {
  projectEstimateFields,
  projectLedgerStatusValidator,
} from "../_validators/tableFields";

const HOUR_MS = 60 * 60 * 1000;
const MAX_ESTIMATE_HOURS = 365 * 24;

/** What the project ledger shows beside the tasks and the Log. */
export const getLedger = authQuery({
  args: { projectId: v.id("projects") },
  returns: v.union(
    v.null(),
    v.object({
      startedAt: v.number(),
      completedAt: v.optional(v.number()),
      status: v.optional(projectLedgerStatusValidator),
      estimates: v.array(
        v.object({
          _id: v.id("projectEstimates"),
          _creationTime: v.number(),
          ...projectEstimateFields,
        }),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project || !(await hasRepoAccess(ctx.db, project.repoId, ctx.userId))) {
      return null;
    }
    return {
      startedAt: project.projectStartDate ?? project._creationTime,
      completedAt: project.completedAt,
      status: project.ledgerStatus,
      estimates: await ctx.db
        .query("projectEstimates")
        .withIndex("by_project", (q) => q.eq("projectId", project._id))
        .order("desc")
        .take(LIST_LIMIT),
    };
  },
});

export async function addProjectEstimate(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  estimate: { minHoursLeft: number; maxHoursLeft: number; reason: string },
): Promise<{ earliestAt: number; latestAt: number }> {
  const { minHoursLeft, maxHoursLeft } = estimate;
  const reason = estimate.reason.trim();
  if (
    !(minHoursLeft >= 0) ||
    !(maxHoursLeft > 0) ||
    minHoursLeft > maxHoursLeft ||
    maxHoursLeft > MAX_ESTIMATE_HOURS
  ) {
    throw new Error(
      `The estimate must be a range: minHoursLeft from 0, up to maxHoursLeft, at most ${MAX_ESTIMATE_HOURS} hours.`,
    );
  }
  if (!reason) throw new Error("Give the reason for this estimate.");
  const now = Date.now();
  const window = {
    earliestAt: now + minHoursLeft * HOUR_MS,
    latestAt: now + maxHoursLeft * HOUR_MS,
  };
  await ctx.db.insert("projectEstimates", {
    projectId,
    ...window,
    reason,
    createdAt: now,
  });
  return window;
}

export async function deleteProjectEstimates(
  ctx: MutationCtx,
  projectId: Id<"projects">,
): Promise<number> {
  const rows = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("projectEstimates")
      .withIndex("by_project", (q) => q.eq("projectId", projectId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const row of rows) await ctx.db.delete(row._id);
  return rows.length;
}

/** The ledger as the coordinator last wrote it, for its next turn. */
export async function ledgerPromptBlock(
  ctx: QueryCtx,
  project: Pick<Doc<"projects">, "_id" | "ledgerStatus" | "timeZone">,
): Promise<string> {
  const latest = await ctx.db
    .query("projectEstimates")
    .withIndex("by_project", (q) => q.eq("projectId", project._id))
    .order("desc")
    .first();
  const timeZone = project.timeZone ?? "UTC";
  const status = project.ledgerStatus;
  const lines = [
    status ? `Now: ${status.headline}\n${status.now}` : "",
    status && status.upNext.length > 0
      ? `Up next:\n${status.upNext.map((item) => `- ${item}`).join("\n")}`
      : "",
    latest
      ? `Estimated finish: ${formatInTimeZone(latest.earliestAt, timeZone)} to ${formatInTimeZone(latest.latestAt, timeZone)}. Reason: ${latest.reason}`
      : "Estimated finish: none yet. Give one with update_project_estimate when the work is planned.",
  ].filter((line) => line !== "");
  return `Project ledger (what people see now):\n${lines.join("\n\n")}`;
}
