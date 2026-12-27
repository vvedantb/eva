import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { COMPUTER_OFFLINE_MS } from "@eva/shared/computerProtocol";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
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
    const configId = await ctx.db.insert("repoSnapshots", {
      repoId,
      schedule: "manual",
      buildCommands: ["pnpm build"],
      seedCommands: ["copy-real-data"],
      computerSeedCommands: ["make-sample-data"],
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
    const sessionId = await insertStandaloneSession(ctx.db, { repoId, userId, computerId, title: "Chat", status: "starting" });
    return { repoId, otherRepoId, configId, computerId, sessionId };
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
  const advance = () => t.mutation(internal.computerSnapshots.advance, {});
  const build = async (ref: string) => {
    await advance();
    const { _id: id } = await row();
    const target = await t.query(internal.computerSnapshots.buildTarget, { id });
    if (!target) throw new Error("Nothing to build");
    await t.mutation(internal.computerSnapshots.claimContainer, { id, ref: `container-of-${ref}` });
    await t.mutation(internal.computerSnapshots.publish, { id, ref, fingerprint: target.fingerprint });
    return target;
  };
  return { t, ...ids, place, rows, row, chatEnds, newChat, advance, build };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("repos that a person's computer prepares", () => {
  test("the first chat clones, the build waits for a quiet computer, and the next chat starts from it", async () => {
    const { row, chatEnds, newChat, advance, build } = await fixture();
    expect(await newChat()).toBeNull();
    await advance();
    expect((await row()).build.kind).toBe("waiting");

    await chatEnds();
    const target = await build("snap-1");
    expect(target.seedCommands).toEqual(["make-sample-data"]);
    expect(await newChat()).toBe("snap-1");
    expect((await row()).build.kind).toBe("idle");
  });

  test("changed commands bring a new build, and chats use the old snapshot until it is there", async () => {
    const { t, configId, row, chatEnds, newChat, build } = await fixture();
    await newChat();
    await chatEnds();
    await build("snap-1");
    await t.run((ctx) => ctx.db.patch(configId, { buildCommands: ["pnpm build --all"] }));
    expect(await newChat()).toBe("snap-1");
    expect((await row()).build.kind).toBe("waiting");

    await build("snap-2");
    expect(await newChat()).toBe("snap-2");
    expect((await row()).leftovers).toContainEqual({ kind: "snapshot", ref: "snap-1" });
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

  test("a snapshot that Docker lost is not offered again", async () => {
    const { t, place, row, chatEnds, newChat, build } = await fixture();
    await newChat();
    await chatEnds();
    await build("snap-1");
    await t.mutation(internal.computerSnapshots.markLost, { ...place, ref: "snap-1" });
    expect(await newChat()).toBeNull();
    expect((await row()).build.kind).toBe("waiting");
  });

  test("a failed build rests for a day, but one that the computer left tries again when it is back", async () => {
    const { t, computerId, row, chatEnds, newChat, advance } = await fixture();
    await newChat();
    await chatEnds();
    await advance();
    const { _id: id } = await row();
    await t.mutation(internal.computerSnapshots.fail, { id, error: "the packages did not install" });
    await newChat();
    expect((await row()).build.kind).toBe("failed");
    await t.run((ctx) => ctx.db.patch(id, { build: { kind: "failed", at: Date.now() - 2 * DAY_MS, error: "" } }));
    await newChat();
    await advance();
    expect((await row()).build.kind).toBe("running");

    await t.run((ctx) => ctx.db.patch(computerId, { lastSeenAt: Date.now() - COMPUTER_OFFLINE_MS - 1 }));
    await t.mutation(internal.computerSnapshots.fail, { id, error: "offline" });
    expect((await row()).build.kind).toBe("waiting");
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

describe("the made-up data for a computer", () => {
  test("gives the person who signs in a team with chats, and never touches a database that has data", async () => {
    const t = convexTest(schema, modules);
    expect(await t.mutation(internal.sampleData.fill, { ownerClerkId: OWNER })).toBe(true);
    const signedIn = t.withIdentity({ subject: OWNER });
    const repoId = await t.run(async (ctx) => (await ctx.db.query("githubRepos").first())?._id);
    if (!repoId) throw new Error("No repo");
    const chats = await signedIn.query(api.sessions.list, { repoId });
    expect(chats.length).toBeGreaterThan(0);
    const count = () => t.run(async (ctx) => (await ctx.db.query("sessions").collect()).length);
    const before = await count();
    expect(await t.mutation(internal.sampleData.fill, {})).toBe(false);
    expect(await count()).toBe(before);
  });
});
