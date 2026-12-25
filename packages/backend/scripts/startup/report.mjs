import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { measureBundles, bundleLimits } from "./bundles.mjs";
import { parseArgs } from "node:util";

export const runs = 20;
const startup = {
  "route.navigation": [50, 100],
  "route.repository": [50, 100],
  "route.project": [50, 100],
  "route.session": [50, 100],
  "route.inbox": [50, 100],
  "route.pull": [50, 100],
  "proxy.start": [1000, 1000],
  "proxy.uploadKiB": [95, 95],
  "eva-clerk-ready": [200, 400],
  "eva-convex-connected": [200, 400],
  "eva-convex-ready": [230, 450],
  "eva-shell-frame": [275, 500],
  "eva-preview-open-to-paint": [150, 300],
  "eva-preview-refresh-to-paint": [125, 275],
};

const handoff = {
  "preview.grant": [100, 250],
  "preview.auth": [160, 350],
  "eva-preview-navigation-to-paint": [160, 325],
  "standalone.handoff": [200, 400],
  "standalone.linkToPaint": [350, 650],
  "connected.handoff": [175, 350],
  "connected.linkToPaint": [320, 600],
  "proxy.assetRoundTrip": [20, 50],
  "proxy.beforeUpstream": [2, 10],
  "proxy.upstreamHeaders": [10, 35],
};

const previews = {
  "preview.cold": [350, 800],
  "preview.warm": [150, 300],
  "preview.parallel": [700, 1800],
  "preview.heapKiB": [8192, 8192],
  "proxy.largeAsset": [300, 750],
  "devServer.graphReload": [350, 700],
  "workspace.localSetup": [3000, 3000],
  "devServer.firstRender": [3500, 3500],
  "devServer.hotReload": [300, 700],
  "file.read": [10, 30],
  "file.write": [10, 30],
  "git.status": [200, 400],
};

const interactions = {
  "stream.frame": [50, 50],
  "stream.heapKiB": [4096, 4096],
  heapGrowthKiB: [2048, 2048],
};
for (const device of ["desktop", "mobile"]) {
  const multiplier = device === "mobile" ? 3 : 1;
  for (const [key, median] of Object.entries({
    query: 100, sidebar: 150, chatOpen: 100, palette: 100, typing: 50, largeDiff: 150, restore: 100, tabSwitch: 50, send: 50, stream: 25, search: 100,
  })) {
    interactions[device + "." + key] = [median * multiplier, median * multiplier * 2];
  }
  interactions[device + ".reads"] = [1, 1];
  interactions[device + ".bytes"] = [870, 870];
  interactions[device + ".streamRows"] = [1, 2];
  interactions[device + ".slowFrames"] = [1, 4];
}

const suites = { startup, handoff, previews, interactions };
export const suiteNames = Object.keys(suites);

export function benchOptions(names) {
  const { values } = parseArgs({ options: {
    baseline: { type: "string" }, output: { type: "string" }, suite: { type: "string" },
  } });
  if (names && values.suite !== undefined && !names.includes(values.suite))
    throw new Error("Unknown suite " + values.suite + ". Use " + names.join(" or "));
  return values;
}

function medianOf(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function tolerance(name) {
  if (name.startsWith("bundle.") || name === "mcp.catalogKiB") return { kind: "size" };
  if (name.endsWith(".bytes")) return { kind: "fixed" };
  return { kind: "time", floor: name.startsWith("mcp.") || name.startsWith("reviews.") ? 3 : 50 };
}

export function isRegression(name, { median, p95 }, base) {
  const { kind, floor } = tolerance(name);
  if (kind === "size") return median > base * 1.05;
  return kind === "time" && p95 !== null && median - base > Math.max(floor, base * 0.3);
}

export function needsBase(metrics) {
  const fastestBase = 0;
  return Object.entries(metrics).some(([name, metric]) => isRegression(name, metric, fastestBase));
}

export function checkMetric(samples, limits, base, name = "") {
  if (!samples.length || samples.some(value => !Number.isFinite(value) || value < 0))
    throw new Error("Invalid benchmark data");
  const sorted = [...samples].sort((a, b) => a - b);
  const median = medianOf(sorted);
  const p95 = sorted.length === 1 ? null : sorted[Math.ceil(0.95 * sorted.length) - 1];
  const regression = base != null && isRegression(name, { median, p95 }, base);
  const fail = regression || median > limits[0] || (p95 !== null && p95 > limits[1]);
  return { median, p95, fail };
}

export function report(data, browser) {
  const { suite } = benchOptions();
  const budgets = suite ? { ...suites[suite] } : { ...startup, ...handoff, ...previews, ...interactions };
  if (process.env.EVA_BUNDLE_DIR && (!suite || suite === "startup")) {
    for (const [name, size] of Object.entries(measureBundles(process.env.EVA_BUNDLE_DIR))) {
      budgets[name] = [bundleLimits[name], bundleLimits[name]];
      data.set(name, [size]);
    }
  }
  const measured = new Map();
  for (const name of Object.keys(budgets)) {
    const all = data.get(name);
    const single = name.startsWith("bundle.") || ["stream.frame", "stream.heapKiB", "preview.heapKiB", "heapGrowthKiB", "proxy.start", "proxy.uploadKiB", "workspace.localSetup", "devServer.firstRender"].includes(name);
    if (all?.length !== (single ? 1 : runs + 1)) throw new Error("Missing samples for " + name);
    const samples = single ? all : all.slice(1);
    measured.set(name, samples);
  }
  writeReport(measured, budgets, [
    "### Eva " + (suite ?? "startup") + " benchmarks",
    "",
    "Local Chromium " + browser + ", 20 measured navigations after one warmup. Fixed auth and app fixtures. Milliseconds except KiB, bytes and counts (reads, streamRows and slowFrames).",
    "",
  ], browser);
}

export function writeReport(data, limits, heading, browser) {
  const values = benchOptions();
  const previous = values.baseline && JSON.parse(readFileSync(values.baseline, "utf8"));
  const metrics = {};
  const rows = [
    ...heading,
    "| Metric | Median | p95 | Median change | Limits (median / p95) | Result |",
    "|---|---:|---:|---:|---:|---|",
  ];
  for (const [name, [medianLimit, tailLimit]] of Object.entries(limits)) {
    const samples = data.get(name);
    if (!samples) throw new Error("Missing samples for " + name);
    const single = samples.length === 1;
    const base = previous?.metrics[name]?.median;
    const { median, p95, fail } = checkMetric(samples, limits[name], base, name);
    const delta = base == null ? "-" : (median - base).toFixed(2);
    if (fail) process.exitCode = 1;
    metrics[name] = { median, p95, samples };
    rows.push(["", name, median.toFixed(2), p95?.toFixed(2) ?? "-", delta,
      single ? medianLimit : medianLimit + " / " + tailLimit, fail ? "FAIL" : "pass", ""].join(" | ").trim());
  }
  rows.push("", browser
    ? "A median increase over both 50 ms and 30% also fails. Bundle growth over 5% also fails."
    : "A median increase over 30% also fails if it exceeds 3 ms for Reviews and MCP or 50 ms for builds. Catalog growth over 5% also fails.",
  "Median change compares with the baseline file. In CI that is the base commit, measured on the same runner.",
  "A dash for p95 indicates a single measurement.");
  const markdown = rows.join("\n") + "\n";
  console.log(markdown);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
  if (values.output) writeFileSync(values.output, JSON.stringify({
    commit: process.env.GITHUB_SHA, browser, metrics,
  }, null, 2) + "\n");
}
