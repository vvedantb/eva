import { autoStartTaskRun } from "../_agentTasks/taskRunTurn";
import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { authMutation } from "../functions";
import { loadRunWithAccess } from "./helpers";
import { ensureSubscribed } from "../taskSubscribers";
import type { Doc, Id } from "../_generated/dataModel";
import { chatSeedFields } from "../_sessions/ownedSession";
import { insertWorkSession } from "../_sessions/work";
import { normalizeAIModel } from "../validators";
import { storedComposerTraits } from "../_shared/composerTraits";

/** Files an automation's piece of work as a session in Todo, on the automation's model when it has one. */
export async function insertAutomationTask(
  ctx: MutationCtx,
  params: {
    automation: Doc<"automations">;
    repo: Doc<"githubRepos">;
    userId: Id<"users">;
    title: string;
    description: string;
  },
): Promise<{ sessionId: Id<"sessions">; numId: number }> {
  const { automation, repo, userId, title, description } = params;
  const session = await insertWorkSession(ctx, {
    repo,
    createdBy: userId,
    title,
    workStatus: "todo",
    description,
    chat:
      automation.model === undefined
        ? undefined
        : chatSeedFields({
            model: normalizeAIModel(automation.model),
            traits: storedComposerTraits(null),
          }),
  });
  if (session.numId === undefined) throw new Error("Session has no number");
  await ensureSubscribed(ctx, session._id, userId);
  await ctx.scheduler.runAfter(0, internal.textGen.generateTaskTags, {
    sessionId: session._id,
    title,
    description,
    existingTags: [],
  });
  return { sessionId: session._id, numId: session.numId };
}

export const createTasksFromFindings = authMutation({
  args: {
    runId: v.id("automationRuns"),
    findingIds: v.array(v.string()),
    autoRun: v.boolean(),
  },
  returns: v.array(v.id("sessions")),
  handler: async (ctx, args) => {
    const { run, automation } = await loadRunWithAccess(
      ctx.db,
      ctx.userId,
      args.runId,
    );
    if (!run.findings) throw new Error("Run has no findings");

    const repo = await ctx.db.get(automation.repoId);
    if (!repo) throw new Error("Repo not found");

    const selectedIds = new Set(args.findingIds);
    const updatedFindings = [...run.findings];
    const sessionIds: Id<"sessions">[] = [];

    for (let i = 0; i < updatedFindings.length; i++) {
      const finding = updatedFindings[i];
      if (!selectedIds.has(finding.id) || finding.sessionId) continue;

      const descriptionParts = [finding.description];
      if (finding.filePaths && finding.filePaths.length > 0) {
        descriptionParts.push(`\nFiles: ${finding.filePaths.join(", ")}`);
      }
      if (finding.suggestedFix) {
        descriptionParts.push(`\nSuggested fix: ${finding.suggestedFix}`);
      }

      const { sessionId } = await insertAutomationTask(ctx, {
        automation,
        repo,
        userId: ctx.userId,
        title: finding.title,
        description: descriptionParts.join(""),
      });

      updatedFindings[i] = { ...finding, sessionId };
      sessionIds.push(sessionId);
    }

    await ctx.db.patch(args.runId, { findings: updatedFindings });

    if (args.autoRun) {
      for (const sessionId of sessionIds) {
        await ctx.scheduler.runAfter(0, internal.automations.autoStartTask, {
          sessionId,
          userId: ctx.userId,
        });
      }
    }

    return sessionIds;
  },
});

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
