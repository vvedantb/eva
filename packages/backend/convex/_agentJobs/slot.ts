import type { WorkflowId } from "@convex-dev/workflow";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { cancelTrackedWorkflow, isTrackedWorkflowRunning } from "../workflowManager";
import { closeTurn, findOpenTurn } from "../_chat/turnStore";
import { clearStreamingActivity } from "../streaming";
import { TURN_BACKSTOP_MS } from "@eva/shared/agentTurnLimits";
import { resolveSandboxRepoId } from "../_githubRepos/helpers";
import { scheduleArenaCheckCompletion } from "../_arena/browserRun";
import { buildStaleDocPatch } from "./staleDoc";
import {
  agentJobOwner,
  agentJobStreamingEntityIds,
  type AgentJobOwner,
  type AgentJobOwnerId,
} from "./owner";

function busyMessage(owner: AgentJobOwner): string {
  return owner.kind === "doc"
    ? "Another document task is still running. Wait for it to finish."
    : "This job is already running.";
}

export async function startAgentJob(
  ctx: MutationCtx,
  ownerId: AgentJobOwnerId,
  start: () => Promise<WorkflowId>,
): Promise<string> {
  const owner = agentJobOwner(ctx.db, ownerId);
  const row = await ctx.db.get(ownerId);
  if (!owner || !row) throw new Error("Not found");
  if (await isTrackedWorkflowRunning(ctx, row.activeWorkflowId)) {
    throw new Error(busyMessage(owner));
  }
  const workflowId = String(await start());
  await ctx.db.patch(ownerId, { activeWorkflowId: workflowId });
  await ctx.scheduler.runAfter(TURN_BACKSTOP_MS, internal.agentJobs.handleStale, {
    ownerId,
    workflowId,
  });
  return workflowId;
}

async function findJobTurn(
  ctx: MutationCtx,
  owner: AgentJobOwner,
  workflowId: string | undefined,
): Promise<Doc<"turns"> | null> {
  if (workflowId === undefined) return await findOpenTurn(ctx, owner.id);
  return await ctx.db
    .query("turns")
    .withIndex("by_workflow", (q) => q.eq("workflowId", workflowId))
    .first();
}

async function ephemeralJobSandbox(
  ctx: MutationCtx,
  owner: AgentJobOwner,
  turn: Doc<"turns"> | null,
): Promise<{ sandboxId: string; repoId: Id<"githubRepos"> } | null> {
  const fromTurn =
    turn?.sandboxId !== undefined
      ? { sandboxId: turn.sandboxId, repoId: turn.repoId }
      : null;
  switch (owner.kind) {
    case "doc":
    case "evaluation":
    case "prReview":
      return fromTurn;
    case "automation": {
      if (fromTurn) return fromTurn;
      const run = await ctx.db.get(owner.id);
      if (run?.sandboxId === undefined) return null;
      return {
        sandboxId: run.sandboxId,
        repoId: await resolveSandboxRepoId(ctx.db, run.repoId),
      };
    }
  }
}

export async function stopAgentJob(
  ctx: MutationCtx,
  owner: AgentJobOwner,
  workflowId: string | undefined,
  end: { state: "cancelled" } | { state: "error"; error: string },
): Promise<void> {
  await cancelTrackedWorkflow(ctx, workflowId);
  const turn = await findJobTurn(ctx, owner, workflowId);
  if (turn) {
    await closeTurn(
      ctx,
      turn,
      end.state,
      end.state === "error" ? { error: end.error } : {},
    );
  }
  const streamingEntityIds = new Set(agentJobStreamingEntityIds(owner));
  if (turn) streamingEntityIds.add(turn.streamingEntityId);
  for (const streamingEntityId of streamingEntityIds) {
    await clearStreamingActivity(ctx, streamingEntityId);
  }
  const sandbox = await ephemeralJobSandbox(ctx, owner, turn);
  if (sandbox) {
    await ctx.scheduler.runAfter(0, internal.sandbox.deleteSandbox, sandbox);
  }
}

export async function tearDownStaleAgentJob(
  ctx: MutationCtx,
  owner: AgentJobOwner,
  workflowId: string,
  error: string,
): Promise<void> {
  const row = await ctx.db.get(owner.id);
  if (!row || row.activeWorkflowId !== workflowId) return;
  await stopAgentJob(ctx, owner, workflowId, { state: "error", error });
  const now = Date.now();
  switch (owner.kind) {
    case "doc": {
      const doc = await ctx.db.get(owner.id);
      if (doc) await ctx.db.patch(owner.id, buildStaleDocPatch(doc, now));
      return;
    }
    case "evaluation": {
      const report = await ctx.db.get(owner.id);
      if (!report) return;
      if (report.status === "completed" && report.fixStatus === "fixing") {
        await ctx.db.patch(owner.id, {
          fixStatus: "fix_error",
          activeWorkflowId: undefined,
          updatedAt: now,
        });
        return;
      }
      await ctx.db.patch(owner.id, {
        status: "error",
        error,
        activeWorkflowId: undefined,
        updatedAt: now,
      });
      await scheduleArenaCheckCompletion(ctx, report);
      return;
    }
    case "automation": {
      const run = await ctx.db.get(owner.id);
      if (run?.video?.status === "making") {
        await ctx.db.patch(owner.id, {
          video: { status: "failed", error },
          activeWorkflowId: undefined,
        });
        return;
      }
      await ctx.db.patch(owner.id, {
        status: "error",
        error,
        finishedAt: now,
        activeWorkflowId: undefined,
      });
      return;
    }
    case "prReview":
      await ctx.db.patch(owner.id, {
        state: { kind: "failed", error, at: now },
        activeWorkflowId: undefined,
      });
      return;
  }
}
