import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { v } from "convex/values";
import { bucketProjectProgress } from "@eva/shared/projectProgress";
import { authQuery, hasRepoAccess } from "../functions";

const chartTaskValidator = v.object({
  id: v.id("sessions"),
  numId: v.optional(v.number()),
  title: v.string(),
});

const chartDayValidator = v.object({
  start: v.number(),
  shipped: v.array(v.id("sessions")),
  archived: v.array(v.id("sessions")),
  open: v.number(),
});

export const progressChart = authQuery({
  args: {
    projectId: v.id("projects"),
    tzOffsetMinutes: v.number(),
    nowMs: v.number(),
  },
  returns: v.union(
    v.null(),
    v.object({
      days: v.array(chartDayValidator),
      totals: v.object({
        shipped: v.number(),
        archived: v.number(),
        open: v.number(),
      }),
      tasks: v.array(chartTaskValidator),
    }),
  ),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project || !(await hasRepoAccess(ctx.db, project.repoId, ctx.userId))) {
      return null;
    }
    const sessions = (
      await readAllPages((cursor) =>
        pagedReader(ctx.db)
          .query("sessions")
          .withIndex("by_project_workStatus_deleted_retries", (q) =>
            q.eq("projectId", args.projectId),
          )
          .paginate({ cursor, numItems: READ_PAGE_SIZE }),
      )
    ).filter(
      (session) => session.workStatus !== undefined && session.workStatus !== "draft",
    );
    const progress = bucketProjectProgress(
      sessions.map((session) => ({
        id: session._id,
        createdAt: session.createdAt ?? session._creationTime,
        shippedAt: session.shippedAt,
        closedAt: session.closedAt,
      })),
      args.nowMs,
      args.tzOffsetMinutes,
    );
    const listed = new Set(
      progress.days.flatMap((day) => [...day.shipped, ...day.archived]),
    );
    return {
      ...progress,
      tasks: sessions
        .filter((session) => listed.has(session._id))
        .map((session) => ({ id: session._id, numId: session.numId, title: session.title })),
    };
  },
});
