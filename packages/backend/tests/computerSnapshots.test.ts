import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import type { PreparedContents } from "../convex/_repoSnapshots/contents";
import schema from "../convex/schema";
import { COMPUTER_RUNNER_VERSION } from "../convex/_computers/runnerVersion.generated";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const OWNER = "clerk|snapshot-owner";
const DAY_MS = 24 * 60 * 60_000;

async function fixture() {
  const t = convexTest(schema, modules);
  workflow.register(t);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: OWNER });
    const repo = { owner: "example", installationId: 1, connectedBy: userId };
    const repoId = await ctx.db.insert("githubRepos", { ...repo, name: "shop", backgroundCommands: ["npx convex dev"] });
    const otherRepoId = await ctx.db.insert("githubRepos", { ...repo, name: "help" });
    const cloudSnapshotId = await ctx.db.insert("repoSnapshots", {
      repoId,
      schedule: "manual",
      buildCommands: ["pnpm build"],
      seedCommands: ["copy-real-data"],
      createdAt: 0,
      updatedAt: 0,
    });
    const computerId = await ctx.db.insert("computers", {
      userId,
      name: "Old laptop",
      tokenHash: "hash",
      sealedToken: "sealed",
      setup: { kind: "ready" },
      lastSeenAt: Date.now(),
      createdAt: 0,
    });
    const sessionId = await insertStandaloneSession(ctx.db, { repoId, userId, computerId, title: "Chat", status: "starting", sandboxStartAttempt: 1 });
    return { userId, repoId, otherRepoId, cloudSnapshotId, computerId, sessionId };
  });
  const place = { computerId: ids.computerId, repoId: ids.repoId };
  const rows = () => t.run((ctx) => ctx.db.query("computerSnapshots").collect());
  const row = async () => {
    const [first] = await rows();
    if (!first) throw new Error("No snapshot row");
    return first;
  };
  const chatEnds = () => t.run((ctx) => ctx.db.patch(ids.sessionId, { status: "closed" }));
  const newChat = (repoId: Id<"githubRepos"> = ids.repoId) =>
    t.mutation(internal.computerSnapshots.forNewChat, { ...place, repoId });
  const advance = () =>
    t.mutation(internal.computerSnapshots.advanceComputer, { computerId: ids.computerId });
  const cleaned = async () => {
    const { _id: id, leftovers } = await row();
    for (const { ref } of leftovers) await t.mutation(internal.computerSnapshots.removedLeftover, { id, ref });
    return leftovers.map(({ ref }) => ref);
  };
  const build = async (ref: string, contents?: PreparedContents) => {
    await advance();
    const { _id: id } = await row();
    const target = await t.query(internal.computerSnapshots.buildTarget, { id });
    if (!target) throw new Error("Nothing to build");
    for (const leftover of [
      { kind: "container" as const, ref: `container-of-${ref}` },
      { kind: "snapshot" as const, ref },
    ]) {
      expect(await t.mutation(internal.computerSnapshots.recordLeftover, { id, leftover })).toBe(true);
    }
    await t.mutation(internal.computerSnapshots.publish, { id, ref, fingerprint: target.fingerprint, contents });
    return target;
  };
  return { t, ...ids, place, rows, row, chatEnds, newChat, advance, cleaned, build };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("repos that a person's computer prepares", () => {
  test("the sweep skips only settled snapshots covered by the current access scope", async () => {
    const { t, userId, place, repoId } = await fixture();
    const { scope, id } = await t.run(async ({ db }) => {
      const scope = await db.insert("inboxScopes", { userId, clerkId: OWNER, repoIds: [repoId], emails: [] });
      const id = await db.insert("computerSnapshots", {
        ...place,
        build: { kind: "idle" },
        ready: { builtAt: Date.now(), ref: "image", fingerprint: "with-failure-reasons:abc" },
        leftovers: [],
      });
      return { scope, id };
    });
    const jobs = async () => {
      await t.action(internal.computerSnapshots.advance, {});
      return t.run(async ({ db }) => (await db.system.query("_scheduled_functions").collect()).length);
    };
    expect(await jobs()).toBe(0);
    const ready = await t.run(async ({ db }) => (await db.get(id))?.ready);
    if (!ready) throw new Error("Expected an available snapshot");
    expect(await t.query(internal.computerSnapshots.maintenanceSchedule, {})).toEqual([
      { computerId: place.computerId, at: ready.builtAt + 30 * DAY_MS + 1 },
    ]);
    await t.run(({ db }) => db.patch(scope, { repoIds: [] }));
    expect(await jobs()).toBe(1);
    await t.run(({ db }) => db.delete(scope));
    expect(await jobs()).toBe(2);
    await t.run(async ({ db }) => {
      await db.insert("inboxScopes", { userId, clerkId: OWNER, repoIds: [repoId], emails: [] });
      await db.patch(id, { build: { kind: "waiting", from: 0, tries: 0 } });
    });
    expect(await jobs()).toBe(3);
  });

  test("the first chat clones, the build waits for a quiet computer, and the next chat starts from it", async () => {
    const { row, chatEnds, newChat, advance, cleaned, build } = await fixture();
    expect(await newChat()).toBeNull();
    await advance();
    expect((await row()).build.kind).toBe("waiting");

    await chatEnds();
    const target = await build("snap-1");
    expect(target).toMatchObject({ buildCommands: ["pnpm build"], seedCommands: ["copy-real-data"] });
    expect(await newChat()).toBe("snap-1");
    expect((await row()).build.kind).toBe("idle");
    expect(await cleaned()).toEqual(["container-of-snap-1"]);
  });

  test("a chat of an app with seed commands waits for the first snapshot, which is built at once", async () => {
    const { t, sessionId, row, rows, newChat, build } = await fixture();
    const waits = () => t.mutation(internal.computerSnapshots.holdFirstChat, { sessionId, startAttempt: 1 });
    expect(await waits()).toBe(true);
    expect((await row()).build.kind).toBe("running");
    expect(await waits()).toBe(true);
    expect(await rows()).toHaveLength(1);

    await t.mutation(internal.sessions.expireStuckStart, { sessionId, startAttempt: 1 });
    expect((await t.run((ctx) => ctx.db.get(sessionId)))?.status).toBe("starting");

    await build("snapshot-1");
    expect(await waits()).toBe(false);
    expect(await newChat()).toBe("snapshot-1");

    expect(await t.mutation(internal.sessions.renewStart, { sessionId, startAttempt: 1 })).toBe(2);
    await t.mutation(internal.sessions.expireStuckStart, { sessionId, startAttempt: 1 });
    expect((await t.run((ctx) => ctx.db.get(sessionId)))?.status).toBe("starting");
    await t.mutation(internal.sessions.expireStuckStart, { sessionId, startAttempt: 2 });
    expect((await t.run((ctx) => ctx.db.get(sessionId)))?.status).toBe("closed");
  });

  test("a chat does not wait without seed commands, after a failed build, or when it was stopped", async () => {
    const { t, sessionId, cloudSnapshotId, row, rows } = await fixture();
    const waits = () => t.mutation(internal.computerSnapshots.holdFirstChat, { sessionId, startAttempt: 1 });
    await t.run((ctx) => ctx.db.patch(cloudSnapshotId, { seedCommands: [] }));
    expect(await waits()).toBe(false);
    expect(await rows()).toHaveLength(0);

    await t.run((ctx) => ctx.db.patch(cloudSnapshotId, { seedCommands: ["copy-real-data"] }));
    expect(await waits()).toBe(true);
    await t.run((ctx) => ctx.db.patch(sessionId, { status: "stopping" }));
    expect(await waits()).toBe(false);

    await t.run((ctx) => ctx.db.patch(sessionId, { status: "starting" }));
    await t.mutation(internal.computerSnapshots.fail, { id: (await row())._id, error: "it slept", tryAgain: true });
    expect(await waits()).toBe(true);
    expect((await row()).build.kind).toBe("running");
    await t.mutation(internal.computerSnapshots.fail, { id: (await row())._id, error: "no space", tryAgain: false });
    expect(await waits()).toBe(false);
  });

  test("the limit of a start counts when no build runs that the chat could wait for", async () => {
    const { t, sessionId, computerId, row, newChat } = await fixture();
    await newChat();
    await t.run((ctx) => ctx.db.patch(computerId, { lastSeenAt: 0 }));
    expect(await t.mutation(internal.computerSnapshots.holdFirstChat, { sessionId, startAttempt: 1 })).toBe(true);
    expect((await row()).build.kind).toBe("waiting");
    await t.mutation(internal.sessions.expireStuckStart, { sessionId, startAttempt: 1 });
    expect((await t.run((ctx) => ctx.db.get(sessionId)))?.status).toBe("closed");
    expect(await t.mutation(internal.sessions.renewStart, { sessionId, startAttempt: 1 })).toBeNull();
  });

  test("changed commands bring a new build, and chats use the old snapshot until it is there", async () => {
    const { t, cloudSnapshotId, row, chatEnds, newChat, cleaned, build } = await fixture();
    await newChat();
    await chatEnds();
    await build("snap-1");
    await cleaned();
    const commands = { buildCommands: ["pnpm build --all"], seedCommands: ["copy-more-data"] };
    await t.run((ctx) => ctx.db.patch(cloudSnapshotId, commands));
    expect(await newChat()).toBe("snap-1");
    expect((await row()).build.kind).toBe("waiting");

    const target = await build("snap-2");
    expect(target).toMatchObject(commands);
    expect(await newChat()).toBe("snap-2");
    expect(await cleaned()).toEqual(["container-of-snap-2", "snap-1"]);
  });

  test("a snapshot that an earlier Eva prepared in another way is built again without a new chat", async () => {
    const { t, row, chatEnds, newChat, advance, cleaned, build } = await fixture();
    await newChat();
    await chatEnds();
    await build("snap-1");
    await cleaned();
    await advance();
    expect((await row()).build.kind).toBe("idle");

    const { _id, ready } = await row();
    if (!ready) throw new Error("nothing is ready");
    await t.run((ctx) => ctx.db.patch(_id, { ready: { ...ready, fingerprint: "an-older-way:commands" } }));
    await advance();
    expect((await row()).build.kind).toBe("waiting");
    await advance();
    expect(await row()).toMatchObject({ build: { kind: "running" }, ready: { ref: "snap-1" } });
  });

  test("a snapshot that lacks something is built again after a day, not after a week", async () => {
    const { t, row, chatEnds, newChat, build } = await fixture();
    await newChat();
    await chatEnds();
    await build("snap-1");
    const nextChatAfterTwoDays = async (warning?: string) => {
      const { _id: id, ready } = await row();
      if (!ready) throw new Error("No snapshot");
      const builtAt = Date.now() - 2 * DAY_MS;
      await t.run((ctx) => ctx.db.patch(id, { ready: { ...ready, builtAt, warning } }));
      expect(await newChat()).toBe("snap-1");
      return (await row()).build.kind;
    };
    expect(await nextChatAfterTwoDays()).toBe("idle");
    expect(await nextChatAfterTwoDays("a start command failed")).toBe("waiting");
  });

  test("a computer updates its connector first, because the new one brings a new image", async () => {
    const { t, computerId, sessionId, row, rows, chatEnds, newChat, advance } = await fixture();
    const connector = (connectorVersion: string, refusedVersion?: string) =>
      t.run((ctx) => ctx.db.patch(computerId, { connectorVersion, refusedVersion }));
    await connector("old");
    expect(await t.mutation(internal.computerSnapshots.holdFirstChat, { sessionId, startAttempt: 1 })).toBe(true);
    expect(await rows()).toHaveLength(0);
    await newChat();
    await chatEnds();
    await advance();
    expect((await row()).build.kind).toBe("waiting");
    await connector("old", COMPUTER_RUNNER_VERSION);
    await advance();
    expect((await row()).build.kind).toBe("running");
  });

  test("a computer builds one repo at a time", async () => {
    const { rows, otherRepoId, chatEnds, newChat, advance } = await fixture();
    await newChat();
    await newChat(otherRepoId);
    await chatEnds();
    await advance();
    await advance();
    expect((await rows()).map(({ build }) => build.kind).sort()).toEqual(["running", "waiting"]);
  });

  test("a snapshot that does not start is not offered again, and its image goes", async () => {
    const { t, place, row, chatEnds, newChat, cleaned, build } = await fixture();
    await newChat();
    await chatEnds();
    await build("snap-1");
    await cleaned();
    await t.mutation(internal.computerSnapshots.markLost, { ...place, ref: "snap-1" });
    expect(await newChat()).toBeNull();
    expect((await row()).build.kind).toBe("waiting");
    expect(await cleaned()).toEqual(["snap-1"]);
  });

  test("a build that lost its computer tries again soon and says why, and one that failed rests for a day", async () => {
    const { t, row, chatEnds, newChat, advance } = await fixture();
    await newChat();
    await chatEnds();
    const { _id: id } = await row();
    const fail = (tryAgain: boolean) =>
      t.mutation(internal.computerSnapshots.fail, { id, error: "the packages did not install", tryAgain });
    const wait = (build: Partial<{ from: number; at: number }>) =>
      t.run(async (ctx) => {
        const now = await ctx.db.get(id);
        if (now) await ctx.db.patch(id, { build: { ...now.build, ...build } });
      });
    for (let tries = 1; tries < 3; tries += 1) {
      await advance();
      await fail(true);
      await advance();
      expect((await row()).build).toMatchObject({ kind: "waiting", tries, error: "the packages did not install" });
      await wait({ from: 0 });
    }
    await advance();
    await fail(true);
    expect((await row()).build.kind).toBe("failed");

    await newChat();
    expect((await row()).build.kind).toBe("failed");
    await wait({ at: Date.now() - 2 * DAY_MS });
    await newChat();
    await advance();
    await fail(false);
    expect((await row()).build.kind).toBe("failed");
  });

  test("a build that failed is tried again at once when the app's commands changed", async () => {
    const { t, cloudSnapshotId, row, chatEnds, newChat, advance } = await fixture();
    await newChat();
    await chatEnds();
    await advance();
    const { _id: id } = await row();
    await t.mutation(internal.computerSnapshots.fail, { id, error: "a build command failed", tryAgain: false });
    await newChat();
    expect((await row()).build.kind).toBe("failed");

    await t.run((ctx) => ctx.db.patch(cloudSnapshotId, { buildCommands: ["pnpm build --fixed"] }));
    await newChat();
    expect((await row()).build.kind).toBe("waiting");
  });

  test("an app that the owner can no longer open is not built, and its snapshot goes", async () => {
    const { t, repoId, rows, chatEnds, newChat, advance, cleaned, build } = await fixture();
    await newChat();
    await chatEnds();
    await build("snap-1");
    await cleaned();
    const strangerId = await t.run((ctx) => ctx.db.insert("users", {}));
    await t.run((ctx) => ctx.db.patch(repoId, { connectedBy: strangerId }));
    await advance();
    expect(await cleaned()).toEqual(["snap-1"]);
    await advance();
    expect(await rows()).toEqual([]);

    await newChat();
    await advance();
    expect((await rows()).map(({ build: { kind } }) => kind)).not.toContain("running");
  });

  test("the owner sees how a copy differs from the cloud's, until both are the same again", async () => {
    const { t, repoId, cloudSnapshotId, computerId, chatEnds, newChat, build } = await fixture();
    const contents = (rows: number): PreparedContents => ({ tools: [], containers: [], tables: [{ name: "orders", rows }] });
    const buildInCloud = async (name: string, rows: number, commands?: string) => {
      const buildId = await t.run((ctx) =>
        ctx.db.insert("snapshotBuilds", { repoSnapshotId: cloudSnapshotId, status: "running", triggeredBy: "manual", logs: "", startedAt: 0 }),
      );
      await t.mutation(internal.repoSnapshots.setSeededSnapshotName, {
        buildId,
        repoId,
        seededSnapshotName: name,
        seededFingerprint: commands ?? (await t.query(internal.repoSnapshots.getCurrentSeedFingerprint, { repoId })) ?? "",
        contents: contents(rows),
      });
    };
    const owner = t.withIdentity({ subject: OWNER });
    const problem = async () => (await owner.query(api.computers.list, {}))[0]?.repos[0]?.problem;

    await newChat();
    await chatEnds();
    await build("snap-1", contents(0));
    expect(await problem()).toBeUndefined();
    await buildInCloud("cloud-1", 500);
    expect(await problem()).toBe("not the same as in the cloud: no data in orders");
    await buildInCloud("cloud-2", 500, "other commands");
    expect(await problem()).toBeUndefined();
    await buildInCloud("cloud-3", 0);
    expect(await problem()).toBeUndefined();

    await buildInCloud("cloud-4", 500);
    await owner.mutation(api.computers.remove, { computerId });
    expect(await t.run((ctx) => ctx.db.query("preparedContents").collect())).toMatchObject([{ repoId, tables: [{ rows: 500 }] }]);
  });

  test("the owner sees the state on the computer, and removing the computer forgets it", async () => {
    const { t, computerId, rows, chatEnds, newChat, build } = await fixture();
    const owner = t.withIdentity({ subject: OWNER });
    const shown = async () => (await owner.query(api.computers.list, {}))[0]?.repos;
    await newChat();
    expect(await shown()).toEqual([{ label: "shop", state: "waiting" }]);
    await chatEnds();
    await build("snap-1");
    expect(await shown()).toEqual([{ label: "shop", state: "ready" }]);
    await owner.mutation(api.computers.remove, { computerId });
    expect(await rows()).toEqual([]);
  });
});
