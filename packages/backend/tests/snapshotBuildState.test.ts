import { convexTest } from "convex-test";
import workflowTest from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { workflow } from "../convex/workflowManager";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

async function fixture() {
  const t = convexTest(schema, modules);
  workflowTest.register(t);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|snap" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const repoSnapshotId = await ctx.db.insert("repoSnapshots", {
      repoId,
      schedule: "daily",
      createdAt: 0,
      updatedAt: 0,
      baseSnapshotId: "snap_base_old",
    });
    return { repoId, repoSnapshotId };
  });
  const startBuild = () =>
    t.mutation(internal.repoSnapshots.startBuildForRepo, {
      repoId: ids.repoId,
    });
  const build = (id: Id<"snapshotBuilds">) =>
    t.run(async (ctx) => ctx.db.get(id));
  return { t, ...ids, startBuild, build };
}

describe("snapshot build state", () => {
  test(
    "an expired build stops its workflow and its late writes are dropped",
    async () => {
      const f = await fixture();
      const stale = await f.startBuild();
      await f.t.run(async (ctx) =>
        ctx.db.patch(stale, { startedAt: Date.now() - 31 * 60 * 1000 }),
      );

      const fresh = await f.startBuild();
      const expired = await f.build(stale);
      expect(expired?.status).toBe("error");
      const staleWorkflowId = expired?.workflowId;
      if (staleWorkflowId === undefined) throw new Error("no workflow id");
      const status = await f.t.run(async (ctx) =>
        workflow.status(ctx, staleWorkflowId),
      );
      expect(status.type).toBe("canceled");

      await f.t.mutation(internal.repoSnapshots.setSeededSnapshotName, {
        repoId: f.repoId,
        seededSnapshotName: "snap_fresh",
        buildId: fresh,
      });
      await f.t.mutation(internal.repoSnapshots.completeBuild, {
        buildId: fresh,
        status: "success",
        logs: "",
      });

      const staleLogs = expired?.logs;
      expect(
        await f.t.mutation(internal.repoSnapshots.setSeededSnapshotName, {
          repoId: f.repoId,
          seededSnapshotName: "snap_stale",
          buildId: stale,
        }),
      ).toBe(false);
      expect(
        await f.t.mutation(internal.repoSnapshots.setBaseSnapshotId, {
          repoSnapshotId: f.repoSnapshotId,
          baseSnapshotId: "snap_base_stale",
          buildId: stale,
        }),
      ).toBe(false);
      await f.t.mutation(internal.repoSnapshots.appendLogs, {
        buildId: stale,
        chunk: "late log\n",
      });
      await f.t.mutation(internal.repoSnapshots.recordSeededApp, {
        buildId: stale,
        repoId: f.repoId,
        status: "seeded",
        seededSnapshotName: "snap_stale",
      });

      const state = await f.t.run(async (ctx) => ({
        repo: await ctx.db.get(f.repoId),
        config: await ctx.db.get(f.repoSnapshotId),
        stale: await ctx.db.get(stale),
      }));
      expect(state.repo?.seededSnapshotName).toBe("snap_fresh");
      expect(state.config?.baseSnapshotId).toBe("snap_base_old");
      expect(state.stale?.logs).toBe(staleLogs);
      expect(state.stale?.seededApps).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "a running build's writes still land",
    async () => {
      const f = await fixture();
      const buildId = await f.startBuild();
      expect(
        await f.t.mutation(internal.repoSnapshots.setBaseSnapshotId, {
          repoSnapshotId: f.repoSnapshotId,
          baseSnapshotId: "snap_base_new",
          buildId,
        }),
      ).toBe(true);
      await f.t.mutation(internal.repoSnapshots.appendLogs, {
        buildId,
        chunk: "hello\n",
      });
      const state = await f.t.run(async (ctx) => ({
        config: await ctx.db.get(f.repoSnapshotId),
        build: await ctx.db.get(buildId),
      }));
      expect(state.config?.baseSnapshotId).toBe("snap_base_new");
      expect(state.build?.logs).toBe("hello\n");
    },
    TIMEOUT_MS,
  );
});
