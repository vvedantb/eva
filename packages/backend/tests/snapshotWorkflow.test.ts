import { afterEach, expect, test, vi } from "bun:test";
import { convexTest } from "convex-test";
import workflowTest from "@convex-dev/workflow/test";
import { internal } from "../convex/_generated/api";
import { internalAction } from "../convex/_generated/server";
import * as repoSnapshots from "../convex/repoSnapshots";
import schema from "../convex/schema";
import { workflow } from "../convex/workflowManager";
import { modules } from "./_helpers/convexModules";

afterEach(() => vi.useRealTimers());

async function build(outcome: "done" | "failed", pollBatchSize?: number) {
  vi.useFakeTimers();
  let seed = 0;
  let capture = 0;
  let cleanups = 0;
  const noop = internalAction(async () => null);
  const t = convexTest(schema, {
    ...modules,
    "../convex/repoSnapshots.ts": async () => repoSnapshots,
    "../convex/_evaConfig/sync.ts": async () => ({ syncEvaConfig: noop }),
    "../convex/sandbox.ts": async () => ({ fetchBaseBranch: noop }),
    "../convex/snapshotActions.ts": async () => ({
      createSeedPrepSandbox: internalAction(async () => ({ ok: true, sandboxId: "prep" })),
      launchSeedRun: noop,
      pollSeedRun: internalAction(async () => ({
        state: ++seed < 5 ? "running" : outcome,
        stage: seed < 4 ? "install" : "build",
        warning: null,
      })),
      fetchSeedDiagnostics: internalAction(async () => "diagnostics"),
      triggerSeededSnapshot: internalAction(async () => ({ snapshotId: "snap_ready", contents: null })),
      pollSeededSnapshotState: internalAction(async () => ++capture < 4 ? "pending" : "ready"),
      deleteSeedPrepSandbox: internalAction(async () => {
        cleanups++;
        return null;
      }),
    }),
  });
  workflowTest.register(t);
  const buildId = await t.run(async (ctx) => {
    const repoId = await ctx.db.insert("githubRepos", { owner: "test", name: "app", installationId: 1 });
    const repoSnapshotId = await ctx.db.insert("repoSnapshots", {
      repoId, schedule: "manual", createdAt: 1, updatedAt: 1,
    });
    const id = await ctx.db.insert("snapshotBuilds", {
      repoSnapshotId, status: "running", startedAt: 1, triggeredBy: "manual", logs: "",
    });
    const workflowId = await workflow.start(ctx, internal.snapshotWorkflow.snapshotBuildWorkflow, {
      buildId: id, repoSnapshotId, fencedPublication: true, pollBatchSize,
    });
    await ctx.db.patch(id, { workflowId });
    return id;
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers, 500);
  const row = await t.run(({ db }) => db.get(buildId));
  return { row, seed, capture, cleanups };
}

test("poll batches keep stage changes and publish once across batch boundaries", async () => {
  const result = await build("done", 2);
  expect(result).toMatchObject({ row: { status: "success" }, seed: 5, capture: 4, cleanups: 1 });
  expect(result.row?.logs.match(/stage: .+/g)).toEqual([
    "stage: install (~20s in)",
    "stage: build (~80s in)",
  ]);
});

test("a failed batch ends the build and cleans up without capturing", async () => {
  expect(await build("failed", 2)).toMatchObject({
    row: { status: "error" }, seed: 5, capture: 0, cleanups: 1,
  });
});

test("builds started before batching still use the original poll sequence", async () => {
  expect(await build("done")).toMatchObject({
    row: { status: "success" }, seed: 5, capture: 4, cleanups: 1,
  });
});
