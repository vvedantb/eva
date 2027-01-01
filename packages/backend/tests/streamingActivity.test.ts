import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import { joinActivity } from "@eva/shared/liveActivity";
import {
  STEPS_PER_CHUNK,
  splitActivity,
} from "../convex/_streaming/activityChunks";
import schema from "../convex/schema";
import { clearStreamingActivity } from "../convex/streaming";
import { modules } from "./_helpers/convexModules";

const ENTITY = "stream-under-test";

type Step = { type: string; label: string; output?: string };

function steps(count: number): Step[] {
  return Array.from({ length: count }, (_, n) => ({
    type: "tool",
    label: `Step ${n} — "quoted" 🚀 ],[`,
    output: "o".repeat(n),
  }));
}

function streamFixture() {
  const t = convexTest(schema, modules);
  return {
    beat: (list: readonly Step[], currentContent = "") =>
      t.mutation(internal.streaming.internalSet, {
        entityId: ENTITY,
        currentActivity: JSON.stringify(list),
        currentContent,
      }),
    live: () => t.query(internal.streaming.internalGet, { entityId: ENTITY }),
    rows: () =>
      t.run(async (ctx) => ({
        row: await ctx.db.query("streamingActivity").unique(),
        chunks: await ctx.db.query("streamingActivityChunks").collect(),
      })),
    pages: () => t.run(({ db }) => db.query("streamingChunkPages").collect()),
    clear: () => t.run((ctx) => clearStreamingActivity(ctx, ENTITY)),
  };
}

describe("splitActivity", () => {
  test("joins back to the exact text for every list length", () => {
    for (let count = 0; count <= STEPS_PER_CHUNK * 3 + 1; count++) {
      const activity = JSON.stringify(steps(count));
      const { chunks, tail } = splitActivity(activity);
      expect(chunks).toHaveLength(Math.floor(count / STEPS_PER_CHUNK));
      expect(joinActivity(chunks, tail)).toBe(activity);
    }
  });

  test("keeps text that is not a step list whole", () => {
    for (const activity of ["", "not json", '{"type":"tool"}']) {
      expect(splitActivity(activity)).toEqual({ chunks: [], tail: activity });
    }
  });
});

describe("live output rows", () => {
  test("a large step stays off the heartbeat row across text updates", async () => {
    const stream = streamFixture();
    const large = { type: "bash", label: "output", output: "\u754c".repeat(900) };
    await stream.beat([large]);
    const before = await stream.rows();
    expect(before.row?.currentActivity).toBe("[]");
    expect(before.chunks).toHaveLength(1);
    const list = [large, ...steps(2)];
    await stream.beat(list, "more");
    expect((await stream.rows()).chunks).toEqual(before.chunks);
    expect((await stream.live())?.currentActivity).toBe(JSON.stringify(list));
  });

  test("a new step leaves the finished chunks and a long turn's row small", async () => {
    const stream = streamFixture();
    const list = steps(STEPS_PER_CHUNK * 4 + 1);
    await stream.beat(list.slice(0, -1));
    const before = await stream.rows();
    await stream.beat(list, "Answer so far");
    const after = await stream.rows();

    expect(after.chunks).toEqual(before.chunks);
    expect(after.chunks).toHaveLength(4);
    expect(JSON.parse(after.row?.currentActivity ?? "")).toHaveLength(1);
    expect(await stream.live()).toEqual({
      currentActivity: JSON.stringify(list),
      currentContent: "Answer so far",
      pendingQuestion: undefined,
    });
  });

  test("trimming an early step rewrites its chunk and no other", async () => {
    const stream = streamFixture();
    const list = steps(STEPS_PER_CHUNK * 3);
    await stream.beat(list);
    const before = await stream.rows();
    const trimmed = list.map((step, n) =>
      n === STEPS_PER_CHUNK + 1 ? { ...step, output: undefined } : step,
    );
    await stream.beat(trimmed);
    const after = await stream.rows();

    expect(after.chunks.map((chunk) => chunk._id)).toEqual(
      before.chunks.map((chunk) => chunk._id),
    );
    expect(
      after.chunks.map((chunk, n) => chunk.steps === before.chunks[n]?.steps),
    ).toEqual([true, false, true]);
    expect((await stream.live())?.currentActivity).toBe(
      JSON.stringify(trimmed),
    );
  });

  test("a shorter list and a clear leave no chunk behind", async () => {
    const stream = streamFixture();
    await stream.beat(steps(STEPS_PER_CHUNK * 3));
    const short = steps(STEPS_PER_CHUNK + 2);
    await stream.beat(short);
    expect((await stream.rows()).chunks).toHaveLength(1);
    expect((await stream.live())?.currentActivity).toBe(JSON.stringify(short));

    await stream.clear();
    expect(await stream.rows()).toEqual({ row: null, chunks: [] });
    expect(await stream.live()).toBeNull();
  });

  test("appending text after a 32 KiB response fits a 4 KiB read budget", async () => {
    const t = convexTest({ schema, modules, transactionLimits: { bytesRead: 4096 } });
    const beat = (currentContent: string) => t.mutation(internal.streaming.internalSet, {
      entityId: ENTITY,
      currentActivity: "[]",
      currentContent,
    });
    const prefix = "x".repeat(32768);
    await beat(prefix);
    await beat(prefix + "next");
    const row = await t.run(ctx => ctx.db.query("streamingActivity").unique());
    expect(row?.currentContent).toBe("next");
  });

  test("text chunks preserve Unicode, corrections and cleanup", async () => {
    const stream = streamFixture();
    const prefix = "x".repeat(2047) + "\u{1F680}" + "y".repeat(2500);
    await stream.beat([], prefix);
    const before = await stream.rows();
    expect(before.row?.contentChunks).toHaveLength(4);
    await stream.beat([], prefix + " appended");
    expect((await stream.rows()).chunks).toEqual(before.chunks);
    expect((await stream.live())?.currentContent).toBe(prefix + " appended");
    const changed = "z" + prefix.slice(1, 2200);
    await stream.beat([], changed);
    expect((await stream.live())?.currentContent).toBe(changed);
    expect((await stream.rows()).chunks).toHaveLength(2);
    await stream.clear();
    expect((await stream.rows()).chunks).toEqual([]);
  });

  test("a text-only answer can gain and lose tool activity without corrupting the text", async () => {
    const stream = streamFixture();
    const prefix = "a".repeat(511) + "🚀" + "b".repeat(130);
    await stream.beat([], prefix);
    expect((await stream.rows()).row?.currentContent).toBe(prefix);
    await stream.beat(steps(STEPS_PER_CHUNK), prefix);
    expect((await stream.rows()).row?.contentChunks).toHaveLength(1);
    expect((await stream.live())?.currentContent).toBe(prefix);
    await stream.beat([], prefix);
    expect((await stream.rows()).chunks).toEqual([]);
    expect((await stream.live())?.currentContent).toBe(prefix);
  });

  test("finishing an eight-step group keeps earlier large outputs in their original chunks", async () => {
    const stream = streamFixture();
    const list = steps(8).map(step => ({ ...step, output: "x".repeat(2500) }));
    await stream.beat(list.slice(0, 7));
    const before = await stream.rows();
    await stream.beat(list);
    expect((await stream.rows()).chunks.slice(0, 7)).toEqual(before.chunks);
    expect((await stream.live())?.currentActivity).toBe(JSON.stringify(list));
  });

  test("correcting an early page preserves later chunks and shrinking removes unused pages", async () => {
    const stream = streamFixture();
    const list = steps(60).map(step => ({ ...step, output: "x".repeat(2300) }));
    await stream.beat(list);
    const before = await stream.rows();
    const smaller = list.map((step, i) => i < 10 ? { ...step, output: "" } : step);
    await stream.beat(smaller);
    expect((await stream.live())?.currentActivity).toBe(JSON.stringify(smaller));
    const after = await stream.rows();
    expect(after.chunks.slice(-24)).toEqual(before.chunks.slice(-24));
    await stream.beat(list);
    expect((await stream.live())?.currentActivity).toBe(JSON.stringify(list));
    await stream.beat(list.slice(0, 3));
    expect((await stream.rows()).chunks).toHaveLength(3);
    expect((await stream.live())?.currentActivity).toBe(JSON.stringify(list.slice(0, 3)));
    await stream.beat(list);
    await stream.clear();
    expect(await stream.rows()).toEqual({ row: null, chunks: [] });
    expect(await stream.pages()).toEqual([]);
  });

  test("a real heartbeat appends after 240 large steps within a 2 KB read budget", async () => {
    const t = convexTest({ schema, modules, transactionLimits: { bytesRead: 2000 } });
    const turnId = await t.run(async ({ db }) => {
      const userId = await db.insert("users", {});
      const repoId = await db.insert("githubRepos", { owner: "test", name: "heartbeat", installationId: 1 });
      const sessionId = await db.insert("sessions", { repoId, userId, title: "Test", status: "active" });
      return db.insert("turns", {
        entityId: sessionId, streamingEntityId: ENTITY, repoId, sessionId, state: "running",
        open: true, leaseGeneration: 1, leaseExpiresAt: Date.now() + 600_000, turnStartedAt: Date.now(),
        model: "claude:sonnet",
      });
    });
    const list = steps(240).map(step => ({ ...step, output: "x".repeat(2200) }));
    const beat = (currentActivity: string) => t.mutation(internal.turns.heartbeat, {
      turnId, leaseGeneration: 1, entityId: ENTITY, touchOnly: false, currentActivity,
    });
    expect((await beat(JSON.stringify(list))).status).toBe("renewed");
    expect((await beat(JSON.stringify([...list, ...steps(1)]))).status).toBe("renewed");
    const row = await t.run(({ db }) => db.query("streamingActivity").unique());
    expect(row?.currentActivity).toBe(JSON.stringify(steps(1)));
  });

  test("a live subscriber skips completed pages and the first half KiB of text", async () => {
    const t = convexTest({ schema, modules, transactionLimits: { bytesRead: 2500 } });
    const entityId = await t.run(async ({ db }) => {
      const userId = await db.insert("users", { clerkId: "viewer" });
      const repoId = await db.insert("githubRepos", { owner: "test", name: "stream", installationId: 1, connectedBy: userId });
      return db.insert("sessions", { repoId, userId, title: "Test", status: "active" });
    });
    const currentActivity = JSON.stringify(steps(240).map(step => ({ ...step, output: "x".repeat(1200) })));
    await t.mutation(internal.streaming.internalSet, { entityId, currentActivity, currentContent: "x".repeat(512) + "end" });
    const head = await t.withIdentity({ subject: "viewer" }).query(api.streaming.live, { entityId });
    expect(head?.pageIds).toHaveLength(10);
    expect(head?.chunkIds).toEqual([]);
    expect(head?.contentChunkIds).toHaveLength(1);
    expect(head?.currentContent).toBe("end");
  });

  test("a beat that changes nothing writes nothing", async () => {
    const stream = streamFixture();
    await stream.beat(steps(STEPS_PER_CHUNK + 1), "Same");
    const before = await stream.rows();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await stream.beat(steps(STEPS_PER_CHUNK + 1), "Same");
    expect(await stream.rows()).toEqual(before);
  });
});
