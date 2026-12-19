import { expect, spyOn, test } from "bun:test";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

test("only signed-in clients can report bounded numeric performance metrics", async () => {
  const t = convexTest(schema, modules);
  const args = { compact: false, samples: [{ name: "chatOpen", value: 20 }] };
  await expect(t.mutation(api.performanceMetrics.collect, args)).rejects.toThrow();
  await t.run(ctx => ctx.db.insert("users", {
    clerkId: "test-perf", firstName: "Sample", email: "sample@example.invalid",
  }));
  const user = t.withIdentity({ subject: "test-perf" });
  for (const samples of [
    [{ name: "secret", value: 42 }], [{ name: "fileOpen", value: -1 }],
    [{ name: "fileOpen", value: Infinity }], Array(65).fill(args.samples[0]),
    [{ name: "chatOpen", value: 10, text: "private" }],
  ]) await expect(user.mutation(api.performanceMetrics.collect, { ...args, samples })).rejects.toThrow();
  await user.mutation(api.performanceMetrics.collect, args);
  const rows = await t.run(ctx => ctx.db.query("performanceSamples").collect());
  expect(rows).toHaveLength(1);
  expect(Object.keys(rows[0]).sort()).toEqual(["_creationTime", "_id", "samples", "source"]);
  expect(rows[0].samples).toEqual(args.samples);
  for (const native of ["android", "ios"] as const) {
    await user.mutation(api.performanceMetrics.collect, {
      native, compact: true, samples: [{ name: "nativeReady", value: 500 }],
    });
  }
  const report = await t.mutation(internal.performanceMetrics.summary, {});
  expect(report.metrics.map(row => row.name)).toEqual(expect.arrayContaining(["android.nativeReady", "ios.nativeReady"]));
});

test("summary separates platforms, bounds the report window and purges expired data", async () => {
  const t = convexTest(schema, modules);
  const now = Date.now();
  await t.run(async ctx => {
    for (const source of ["compact", "web"] as const) {
      await ctx.db.insert("performanceSamples", { source, samples:
        Array.from({ length: 20 }, (_, i) => ({ name: "search", value: i + 1 })),
      });
    }
  });
  const current = await t.mutation(internal.performanceMetrics.summary, {});
  expect(current.metrics).toHaveLength(2);
  expect(current.metrics).toContainEqual({ name: "web.search", count: 20, median: 10.5, p95: 19, p99: 20 });
  await t.mutation(internal.performanceMetrics.expire, {});
  expect((await t.mutation(internal.performanceMetrics.summary, {})).metrics).toHaveLength(2);
  const clock = spyOn(Date, "now").mockReturnValue(now + 8 * 86400000);
  try {
    expect((await t.mutation(internal.performanceMetrics.summary, {})).metrics).toHaveLength(0);
    await t.mutation(internal.performanceMetrics.expire, {});
    expect(await t.run(ctx => ctx.db.query("performanceSamples").collect())).toHaveLength(0);
  } finally {
    clock.mockRestore();
  }
});
