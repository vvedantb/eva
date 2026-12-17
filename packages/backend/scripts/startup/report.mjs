import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

export const runs = 20;
const budgets = {
  "proxy.start": [1000, 1000],
  "proxy.uploadKiB": [95, 95],
  "eva-clerk-ready": [200, 400],
  "eva-convex-connected": [200, 400],
  "eva-convex-ready": [230, 450],
  "eva-shell-frame": [275, 500],
  "eva-preview-open-to-paint": [150, 300],
  "eva-preview-refresh-to-paint": [125, 275],
  "eva-preview-navigation-to-paint": [160, 325],
  "standalone.handoff": [200, 400],
  "standalone.linkToPaint": [350, 650],
  "connected.handoff": [175, 350],
  "connected.linkToPaint": [320, 600],
  "proxy.assetRoundTrip": [20, 50],
  "proxy.beforeUpstream": [2, 10],
  "proxy.upstreamHeaders": [10, 35],
};

export function checkMetric(samples, limits, base) {
  if (!samples.length || samples.some(value => !Number.isFinite(value) || value < 0))
    throw new Error("Invalid benchmark data");
  const sorted = [...samples].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  const p95 = sorted.length === 1 ? null : sorted[Math.ceil(0.95 * sorted.length) - 1];
  const regression = p95 !== null && base != null && median - base > Math.max(50, base * 0.5);
  const fail = regression || median > limits[0] || (p95 !== null && p95 > limits[1]);
  return { median, p95, fail };
}

export function report(data, browser) {
  const { values } = parseArgs({ options: {
    baseline: { type: "string" }, output: { type: "string" },
  } });
  const previous = values.baseline && JSON.parse(readFileSync(values.baseline, "utf8"));
  const metrics = {};
  const rows = [
    "### Eva startup benchmarks",
    "",
    "Local Chromium " + browser + ", 20 measured navigations after one warmup. Fixed auth and app fixtures. Milliseconds except upload size.",
    "",
    "| Metric | Median | p95 | Median change | Limits (median / p95) | Result |",
    "|---|---:|---:|---:|---:|---|",
  ];
  for (const [name, [medianLimit, tailLimit]] of Object.entries(budgets)) {
    const all = data.get(name);
    const single = name === "proxy.start" || name === "proxy.uploadKiB";
    if (all?.length !== (single ? 1 : runs + 1)) throw new Error("Missing samples for " + name);
    const samples = single ? all : all.slice(1);
    const base = previous?.metrics[name]?.median;
    const { median, p95, fail } = checkMetric(samples, budgets[name], base);
    const delta = base == null ? "-" : (median - base).toFixed(2);
    if (fail) process.exitCode = 1;
    metrics[name] = { median, p95, samples };
    rows.push(["", name, median.toFixed(2), p95?.toFixed(2) ?? "-", delta,
      single ? medianLimit : medianLimit + " / " + tailLimit, fail ? "FAIL" : "pass", ""].join(" | ").trim());
  }
  rows.push("", "A median increase over both 50 ms and 50% also fails. Proxy start and upload are single samples.");
  const markdown = rows.join("\n") + "\n";
  console.log(markdown);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
  if (values.output) writeFileSync(values.output, JSON.stringify({
    commit: process.env.GITHUB_SHA, browser, metrics,
  }, null, 2) + "\n");
}
