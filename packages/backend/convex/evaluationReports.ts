import { autoStartTaskRun } from "./_agentTasks/taskRunTurn";
import { insertWorkSession } from "./_sessions/work";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { authMutation, authQuery, hasRepoAccess } from "./functions";
import {
  arenaScenarioResultValidator,
  evaluationReportFields,
} from "./validators";
import { LIST_LIMIT } from "./_shared/readLimits";
import { ensureSubscribed } from "./taskSubscribers";

const reportValidator = v.object({
  _id: v.id("evaluationReports"),
  _creationTime: v.number(),
  ...evaluationReportFields,
  scenarioResults: v.optional(
    v.array(
      v.object({
        ...arenaScenarioResultValidator.fields,
        screenshotUrl: v.optional(v.string()),
      }),
    ),
  ),
});

export const listByDoc = authQuery({
  args: { docId: v.id("docs") },
  returns: v.array(reportValidator),
  handler: async (ctx, args) => {
    const doc = await ctx.db.get(args.docId);
    if (!doc || !(await hasRepoAccess(ctx.db, doc.repoId, ctx.userId)))
      return [];
    const reports = await ctx.db
      .query("evaluationReports")
      .withIndex("by_doc", (q) => q.eq("docId", args.docId))
      .order("desc")
      .take(LIST_LIMIT);
    const withUrls = await Promise.all(
      reports.map(async (report) => ({
        ...report,
        scenarioResults: report.scenarioResults
          ? await Promise.all(
              report.scenarioResults.map(async (result) => ({
                ...result,
                screenshotUrl: result.screenshotStorageId
                  ? ((await ctx.storage.getUrl(result.screenshotStorageId)) ??
                    undefined)
                  : undefined,
              })),
            )
          : undefined,
      })),
    );
    return withUrls.sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const createTasksFromIssues = authMutation({
  args: {
    reportId: v.id("evaluationReports"),
    issueIds: v.array(v.string()),
    autoRun: v.boolean(),
  },
  returns: v.array(v.id("sessions")),
  handler: async (ctx, args) => {
    const report = await ctx.db.get(args.reportId);
    if (!report) throw new Error("Report not found");
    if (!(await hasRepoAccess(ctx.db, report.repoId, ctx.userId))) {
      throw new Error("Not authorized");
    }

    const doc = await ctx.db.get(report.docId);
    if (!doc) throw new Error("Document not found");

    const repo = await ctx.db.get(report.repoId);
    if (!repo) throw new Error("Repo not found");

    const selectedIds = new Set(args.issueIds);
    const updatedIssues = [...(report.issues ?? [])];
    const sessionIds: Id<"sessions">[] = [];

    for (let i = 0; i < updatedIssues.length; i++) {
      const issue = updatedIssues[i];
      if (!selectedIds.has(issue.id) || issue.sessionId) continue;

      const descriptionParts = [issue.description];
      if (issue.filePaths && issue.filePaths.length > 0) {
        descriptionParts.push(`\nFiles: ${issue.filePaths.join(", ")}`);
      }
      if (issue.suggestedFix) {
        descriptionParts.push(`\nSuggested fix: ${issue.suggestedFix}`);
      }

      const session = await insertWorkSession(ctx, {
        repo,
        createdBy: ctx.userId,
        title: issue.title,
        workStatus: "todo",
        description: descriptionParts.join(""),
      });
      await ensureSubscribed(ctx, session._id, ctx.userId);

      updatedIssues[i] = { ...issue, sessionId: session._id };
      sessionIds.push(session._id);
    }

    await ctx.db.patch(args.reportId, { issues: updatedIssues });

    if (args.autoRun) {
      for (const sessionId of sessionIds) {
        await ctx.scheduler.runAfter(
          0,
          internal.evaluationReports.autoStartTask,
          { sessionId, userId: ctx.userId },
        );
      }
    }

    return sessionIds;
  },
});

/** Runs the session an auto-run evaluation issue created, unless it is running already. */
export const autoStartTask = internalMutation({
  args: {
    sessionId: v.id("sessions"),
    userId: v.id("users"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await autoStartTaskRun(ctx, args.sessionId, args.userId);
    return null;
  },
});
