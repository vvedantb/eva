import { strict as assert } from "node:assert";
import { test } from "node:test";
import { profile, violations } from "./profile.mjs";
import { checkMetric, needsBase } from "./report.mjs";

test("reports the median and nearest-rank p95 and catches a slow tail", () => {
  const values = Array.from({ length: 20 }, (_, n) => 20 - n);
  assert.deepEqual(checkMetric(values, [12, 19]), { median: 10.5, p95: 19, fail: false });
  assert.equal(checkMetric(values, [12, 18]).fail, true);
  assert.equal(checkMetric(values, [10, 20]).fail, true);
});

test("catches relative regressions and tolerates small timing differences", () => {
  const check = (ms, previous) => checkMetric([ms, ms], [300, 500], previous).fail;
  assert.equal(check(151, 100), true);
  assert.equal(check(140, 80), true);
  assert.equal(check(234, 180), false);
  assert.equal(check(235, 180), true);
  assert.equal(check(35, 2), false);
  assert.throws(() => check(NaN, 2));
});

test("profiles uncached and cached executions without persisting content or guessing causality", () => {
  const base = {
    kind: "Completion", identifier: "fixture:list", udfType: "Query",
    executionTime: 0.02, executionTimestamp: 42, requestId: "private",
    usageStats: { databaseReadDocuments: 5, databaseReadBytes: 80, databaseWriteBytes: 20 },
    logLines: ["private"], success: "private",
  };
  const rows = Array.from({ length: 20 }, (_, i) => ({ ...base, executionTime: (i + 1) / 100, cachedResult: i < 2 }));
  const summary = profile([...rows, { ...base, requestId: "other", identifier: "second" },
    { ...base, identifier: "fixture:write", udfType: "Mutation" }], { activeUsers: 2, price: 1 });
  const query = summary.functions.find(row => row.name === "fixture:list");
  assert.deepEqual(query.ms, { p50: 100, p95: 190, p99: 200 });
  assert.equal(summary.functions.find(row => row.type === "Mutation").relatedQueries, 20);
  assert.equal(query.cacheHitPct, 10);
  assert.equal(summary.estimatedUsdPerActiveUser.custom, 1100 / 1e9);
  assert.equal(JSON.stringify(summary).includes("private"), false);
  assert.ok(violations(summary, profile(Array(10).fill(base))).some(text => text.includes("latency regression")));
  assert.ok(violations(profile(Array(5).fill({ ...base, usageStats: { ...base.usageStats, databaseReadDocuments: 1001 } }))).length);
  assert.deepEqual(violations(profile([base])), []);
  const timed = ms => ({ ...base, executionTime: ms / 1000 });
  assert.deepEqual(violations(profile([timed(250)])), []);
  assert.match(violations(profile([timed(500)]))[0], /warning/);
  assert.match(violations(profile([timed(500.001), ...Array(100).fill(base)]))[0], /regression.*over 500/);
  assert.match(violations(profile(Array(5).fill(timed(100))))[0], /target/);
});

test("MCP checks catch latency and catalog growth below fixed budgets", () => {
  const direct = (ms) => checkMetric([ms, ms], [8, 25], 2, "mcp.direct").fail;
  assert.equal(direct(5), false);
  assert.equal(direct(5.1), true);
  assert.equal(checkMetric([144], [150, 150], 136, "mcp.catalogKiB").fail, true);
  assert.equal(checkMetric([144], [150, 150], undefined, "mcp.catalogKiB").fail, false);
  assert.equal(checkMetric([400, 500, 1801], [900, 1800], 480, "build.callback").fail, true);
  const build = (ms) => checkMetric([ms, ms], [900, 1800], 240, "build.callback").fail;
  assert.equal(build(480), false);
  assert.equal(build(500), true);
});

test("Reviews rejects regressions even below its fixed list budget", () => {
  const result = checkMetric([9, 9, 10], [25, 60], 5, "reviews.fullList");
  assert.equal(result.fail, true);
});

test("asks for a base exactly when some base could turn the result into a regression", () => {
  const cases = [
    ["route.inbox", [50, 50], false], ["route.inbox", [51, 51], true],
    ["mcp.ping", [3, 3], false], ["mcp.ping", [3.1, 3.1], true],
    ["bundle.appGzipKiB", [1], true], ["proxy.start", [900], false],
    ["desktop.bytes", [670, 670], false],
  ];
  for (const [name, samples, expected] of cases) {
    const { median, p95 } = checkMetric(samples, [1e6, 1e6], undefined, name);
    assert.equal(needsBase({ [name]: { median, p95 } }), expected, name);
    const fails = [0, 0.01, 1, median / 2, median].some(base => checkMetric(samples, [1e6, 1e6], base, name).fail);
    assert.equal(fails, expected, name + " against real bases");
  }
});
