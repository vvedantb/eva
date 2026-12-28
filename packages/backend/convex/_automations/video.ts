import { v } from "convex/values";
import type { StorageReader, StorageWriter } from "convex/server";
import { repoBasePath } from "@eva/shared";
import type { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { authMutation } from "../functions";
import { workflow } from "../workflowManager";
import { createNotification } from "../notifications";
import { startAgentJob, stopAgentJob } from "../_agentJobs/slot";
import { automationAgent } from "./agent";
import { loadRunWithAccess } from "./helpers";
import { resolveAutomationDoc } from "./systemAutomations";

type RunVideo = NonNullable<Doc<"automationRuns">["video"]>;

function finishedVideo(video: RunVideo | undefined) {
  return video?.status === "ready" || video?.status === "published"
    ? video
    : undefined;
}

async function deleteFiles(
  storage: StorageWriter,
  files: { storageId: Id<"_storage">; posterId?: Id<"_storage"> },
): Promise<void> {
  await Promise.all([
    storage.delete(files.storageId),
    files.posterId && storage.delete(files.posterId),
  ]);
}

export async function runVideoUrl(
  storage: StorageReader,
  run: Doc<"automationRuns">,
): Promise<string | undefined> {
  const video = finishedVideo(run.video);
  return video && ((await storage.getUrl(video.storageId)) ?? undefined);
}

export async function runVideoPosterUrl(
  storage: StorageReader,
  run: Doc<"automationRuns">,
): Promise<string | undefined> {
  const posterId = finishedVideo(run.video)?.posterId;
  return posterId && ((await storage.getUrl(posterId)) ?? undefined);
}

export async function publishedVideoUrl(
  storage: StorageReader,
  run: Doc<"automationRuns">,
): Promise<string | undefined> {
  return run.video?.status === "published"
    ? await runVideoUrl(storage, run)
    : undefined;
}

async function startVideo(
  ctx: MutationCtx,
  run: Doc<"automationRuns">,
  automation: Doc<"automations">,
): Promise<void> {
  const report = run.resultSummary;
  if (run.status !== "success" || !report) {
    throw new Error("Only a finished run with a report can have a video");
  }
  const repo = await ctx.db.get(automation.repoId);
  if (!repo) throw new Error("Repo not found");
  const agent = await automationAgent(ctx, automation, repo);
  await startAgentJob(ctx, run._id, () =>
    workflow.start(ctx, internal.automationVideoWorkflow.automationVideoWorkflow, {
      runId: run._id,
      repoId: automation.repoId,
      userId: automation.createdBy,
      installationId: repo.installationId,
      title: resolveAutomationDoc(automation).title,
      report,
      publishedAt: run.finishedAt ?? run.startedAt,
      agent,
    }),
  );
  const previous = finishedVideo(run.video);
  await ctx.db.patch(run._id, { video: { status: "making" } });
  if (previous) await deleteFiles(ctx.storage, previous);
}

export const startVideoAfterRun = internalMutation({
  args: { runId: v.id("automationRuns") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    const automation = run ? await ctx.db.get(run.automationId) : null;
    if (!run || automation?.makeVideo !== true) return null;
    if (run.status !== "success" || !run.resultSummary) return null;
    await startVideo(ctx, run, automation);
    return null;
  },
});

export const makeRunVideo = authMutation({
  args: { runId: v.id("automationRuns") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { run, automation } = await loadRunWithAccess(
      ctx.db,
      ctx.userId,
      args.runId,
    );
    await startVideo(ctx, run, automation);
    return null;
  },
});

export const stopRunVideo = authMutation({
  args: { runId: v.id("automationRuns") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { run } = await loadRunWithAccess(ctx.db, ctx.userId, args.runId);
    if (run.video?.status !== "making") return null;
    await stopAgentJob(
      ctx,
      { kind: "automation", id: run._id },
      run.activeWorkflowId,
      { state: "cancelled" },
    );
    await ctx.db.patch(run._id, {
      video: { status: "failed", error: "Stopped" },
      activeWorkflowId: undefined,
    });
    return null;
  },
});

export const setRunVideoPublished = authMutation({
  args: { runId: v.id("automationRuns"), published: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { run } = await loadRunWithAccess(ctx.db, ctx.userId, args.runId);
    const video = finishedVideo(run.video);
    if (!video) throw new Error("This run has no video");
    await ctx.db.patch(run._id, {
      video: { ...video, status: args.published ? "published" : "ready" },
    });
    return null;
  },
});

/** Settles a video that is still being made; a stopped one stays stopped. */
export const finishRunVideo = internalMutation({
  args: {
    runId: v.id("automationRuns"),
    outcome: v.union(
      v.object({ storageId: v.string(), posterId: v.optional(v.string()) }),
      v.object({ error: v.string() }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, { runId, outcome }) => {
    const run = await ctx.db.get(runId);
    const storageId =
      "storageId" in outcome
        ? ctx.db.system.normalizeId("_storage", outcome.storageId)
        : null;
    const posterId =
      ("posterId" in outcome &&
        outcome.posterId &&
        ctx.db.system.normalizeId("_storage", outcome.posterId)) ||
      undefined;
    if (run?.video?.status !== "making") {
      if (storageId) await deleteFiles(ctx.storage, { storageId, posterId });
      return null;
    }
    const video: RunVideo = storageId
      ? { status: "ready", storageId, posterId }
      : {
          status: "failed",
          error: "error" in outcome ? outcome.error : "The upload was lost",
        };
    await ctx.db.patch(runId, {
      video,
      activeWorkflowId: undefined,
    });
    const automation = await ctx.db.get(run.automationId);
    if (!automation) return null;
    const repo = await ctx.db.get(automation.repoId);
    const title = resolveAutomationDoc(automation).title;
    await createNotification(ctx, {
      userId: automation.createdBy,
      title:
        video.status === "ready"
          ? `Video ready: ${title}`
          : `Video failed: ${title}`,
      repoId: automation.repoId,
      href:
        repo && automation.numId !== undefined
          ? `${repoBasePath(repo)}/automations/${automation.numId}/latest`
          : undefined,
    });
    return null;
  },
});
