import { expect, test } from "bun:test";
import { convexTest } from "convex-test";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";

async function fixture() {
  const t = convexTest(schema, {
    "../convex/_generated/server.ts": () =>
      import("../convex/_generated/server"),
    "../convex/repoSnapshots.ts": () => import("../convex/repoSnapshots"),
  });
  const ids = await t.run(async (ctx) => {
    const connectedBy = await ctx.db.insert("users", {});
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "example",
      name: "app",
      installationId: 1,
      githubId: 1,
      connectedBy,
      seededSnapshotName: "seed-original",
    });
    const repoSnapshotId = await ctx.db.insert("repoSnapshots", {
      repoId,
      schedule: "manual",
      createdAt: 1,
      updatedAt: 1,
      baseSnapshotId: "base-original",
    });
    const buildId = await ctx.db.insert("snapshotBuilds", {
      repoSnapshotId,
      status: "running",
      triggeredBy: "manual",
      logs: "",
      startedAt: 1,
    });
    return { repoId, repoSnapshotId, buildId };
  });
  return { t, ...ids };
}

test("a timed-out build cannot publish or discard its replacement's snapshots", async () => {
  const { t, repoId, repoSnapshotId, buildId } = await fixture();
  const winner = await t.run(async (ctx) => {
    await ctx.db.patch(buildId, {
      status: "error",
      error: "Timed out",
      completedAt: 2,
    });
    return ctx.db.insert("snapshotBuilds", {
      repoSnapshotId,
      status: "running",
      triggeredBy: "manual",
      logs: "",
      startedAt: 3,
    });
  });
  expect(
    await t.mutation(internal.repoSnapshots.setBaseSnapshotId, {
      buildId: winner,
      repoSnapshotId,
      baseSnapshotId: "new-base",
    }),
  ).toEqual({ kind: "published", previous: "base-original" });
  expect(
    await t.mutation(internal.repoSnapshots.setSeededSnapshotName, {
      buildId: winner,
      repoId,
      seededSnapshotName: "new-seed",
      seededFingerprint: "new",
    }),
  ).toEqual({ kind: "published", previous: "seed-original" });
  expect(
    await t.mutation(internal.repoSnapshots.setBaseSnapshotId, {
      buildId,
      repoSnapshotId,
      baseSnapshotId: "old-base",
    }),
  ).toEqual({ kind: "rejected", discard: true });
  expect(
    await t.mutation(internal.repoSnapshots.setSeededSnapshotName, {
      buildId,
      repoId,
      seededSnapshotName: "new-seed",
      seededFingerprint: "stale",
    }),
  ).toEqual({ kind: "rejected", discard: false });
  expect(
    await t.mutation(internal.repoSnapshots.setSeededSnapshotName, {
      buildId,
      repoId,
      seededSnapshotName: "old-seed",
    }),
  ).toEqual({ kind: "rejected", discard: true });
  await t.mutation(internal.repoSnapshots.recordSeededApp, {
    buildId,
    repoId,
    status: "seeded",
    seededSnapshotName: "old-seed",
  });
  await t.mutation(internal.repoSnapshots.completeBuild, {
    buildId,
    status: "success",
    logs: "late",
  });
  await t.run(async (ctx) => {
    expect((await ctx.db.get(repoSnapshotId))?.baseSnapshotId).toBe("new-base");
    expect(await ctx.db.get(repoId)).toMatchObject({
      seededSnapshotName: "new-seed",
      seededFingerprint: "new",
    });
    const old = await ctx.db.get(buildId);
    expect(old?.status).toBe("error");
    expect(old?.seededApps).toBeUndefined();
  });
});

test("only the latest running build can publish, including during rollout", async () => {
  const { t, repoSnapshotId, buildId } = await fixture();
  const base = { repoSnapshotId, baseSnapshotId: "late" };
  expect(
    await t.mutation(internal.repoSnapshots.setBaseSnapshotId, base),
  ).toEqual({ kind: "rejected", discard: true });
  const newer = await t.run((ctx) =>
    ctx.db.insert("snapshotBuilds", {
      repoSnapshotId,
      status: "success",
      triggeredBy: "manual",
      logs: "",
      startedAt: 3,
      completedAt: 4,
    }),
  );
  for (const id of [buildId, newer]) {
    expect(
      await t.mutation(internal.repoSnapshots.setBaseSnapshotId, {
        ...base,
        buildId: id,
      }),
    ).toEqual({ kind: "rejected", discard: true });
  }
});

test("an app without a seeded snapshot records what its base snapshot has", async () => {
  const { t, repoId, repoSnapshotId, buildId } = await fixture();
  const contents = { tools: [], containers: [], tables: [{ name: "orders", rows: 5 }] };
  await t.mutation(internal.repoSnapshots.setBaseSnapshotId, { buildId, repoSnapshotId, baseSnapshotId: "base-2", contents });
  expect(await t.run((ctx) => ctx.db.query("preparedContents").collect())).toMatchObject([{ repoId, ...contents }]);
});

test("a build on another provider keeps the base snapshot that sibling apps boot from", async () => {
  const { t, repoId, repoSnapshotId, buildId } = await fixture();
  const siblingId = await t.run(async (ctx) => {
    await ctx.db.patch(repoId, { sandboxProvider: "agent37" });
    const repo = await ctx.db.get(repoId);
    if (!repo) throw new Error("missing fixture");
    return ctx.db.insert("githubRepos", {
      owner: repo.owner,
      name: repo.name,
      installationId: 1,
      githubId: 1,
      connectedBy: repo.connectedBy,
      rootDirectory: "apps/sibling",
    });
  });
  const boot = (id: typeof repoId) =>
    t.query(internal.repoSnapshots.getRepoSnapshotName, { repoId: id });
  const publish = (baseSnapshotId: string) =>
    t.mutation(internal.repoSnapshots.setBaseSnapshotId, {
      buildId,
      repoSnapshotId,
      baseSnapshotId,
    });

  expect(await boot(repoId)).toBeNull();
  expect(await publish("agent37_one")).toEqual({
    kind: "published",
    previous: null,
  });
  expect(await publish("agent37_two")).toEqual({
    kind: "published",
    previous: "agent37_one",
  });
  expect(await boot(repoId)).toEqual({ snapshotName: "agent37_two" });
  expect(await boot(siblingId)).toEqual({ snapshotName: "base-original" });
  expect(
    (await t.query(internal.repoSnapshots.listAllProtectedSnapshotIds, {})).sort(),
  ).toEqual(["agent37_two", "base-original", "seed-original"]);
});
