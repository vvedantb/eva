import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { internal } from "../convex/_generated/api";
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

  test("a beat that changes nothing writes nothing", async () => {
    const stream = streamFixture();
    await stream.beat(steps(STEPS_PER_CHUNK + 1), "Same");
    const before = await stream.rows();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await stream.beat(steps(STEPS_PER_CHUNK + 1), "Same");
    expect(await stream.rows()).toEqual(before);
  });
});
