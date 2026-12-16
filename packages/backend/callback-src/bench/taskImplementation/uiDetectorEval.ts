import { rmSync, writeFileSync } from "fs";
import { join } from "path";
import { isUiImplementationTask } from "@eva/shared/uiTaskPrompt";
import { HILLCLIMB_DIR, type Stratum, loadBriefs, loadCases, writeJson } from "./cases";

/**
 * Layer A: scores `isUiImplementationTask` against human-checked labels on real
 * task briefs. Deterministic and free (no model call). Usage:
 *   bun callback-src/bench/taskImplementation/uiDetectorEval.ts [--variant v1]
 */
const variant = process.argv.includes("--variant")
  ? process.argv[process.argv.indexOf("--variant") + 1]
  : "baseline";
if (variant === undefined || !/^(baseline|v\d+)$/.test(variant)) {
  throw new Error("--variant must be baseline or v<N>");
}

const flowDir = join(HILLCLIMB_DIR, "ui-task-detector");
const outDir = join(flowDir, variant);
rmSync(outDir, { recursive: true, force: true });

const cases = loadCases();
const briefs = loadBriefs(cases.uiDetector.map((row) => row.id));

type Counts = { tp: number; fp: number; fn: number; tn: number };
const zero = (): Counts => ({ tp: 0, fp: 0, fn: 0, tn: 0 });
const all = zero();
const clearOnly = zero();
const byStratum: Record<Stratum, Counts> = { word: zero(), substrOnly: zero(), none: zero() };

function cell(truth: boolean, predicted: boolean): keyof Counts {
  if (truth) return predicted ? "tp" : "fn";
  return predicted ? "fp" : "tn";
}

const rows: string[] = [];
for (const row of cases.uiDetector) {
  const brief = briefs.get(row.id);
  if (brief === undefined) throw new Error(`no brief for ${row.id}`);
  const predicted = isUiImplementationTask(brief);
  const key = cell(row.ui, predicted);
  all[key] += 1;
  byStratum[row.stratum][key] += 1;
  if (row.unclear !== true) clearOnly[key] += 1;
  const input = `${brief.title}\n${brief.description ?? ""}`;
  rows.push(
    JSON.stringify({
      prompt_id: row.id,
      prompt: input,
      tags: [
        row.stratum,
        row.ui ? "label: ui" : "label: not ui",
        ...(row.unclear === true ? ["unclear"] : []),
      ],
      status: "ok",
      stop_reason: "end_turn",
      grade: { correct: predicted === row.ui ? 1 : 0 },
      meta: { predicted, cell: key },
    }),
  );
  writeJson(join(outDir, "traces", `${row.id}_rep0.json`), [
    { role: "user", content: input },
    { role: "assistant", content: `isUiImplementationTask -> ${predicted}` },
  ]);
}
writeFileSync(join(outDir, "results.jsonl"), rows.join("\n") + "\n");

/** Wilson 95% interval for k successes out of n. */
function wilson(k: number, n: number): [number, number] {
  if (n === 0) return [0, 0];
  const z = 1.96;
  const p = k / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [centre - half, centre + half];
}

function metrics(c: Counts) {
  const ratio = (k: number, n: number) => ({
    value: n === 0 ? null : k / n,
    k,
    n,
    ci95: wilson(k, n),
  });
  return {
    counts: c,
    precision: ratio(c.tp, c.tp + c.fp),
    recall: ratio(c.tp, c.tp + c.fn),
    specificity: ratio(c.tn, c.tn + c.fp),
    falsePositiveRate: ratio(c.fp, c.tn + c.fp),
    accuracy: ratio(c.tp + c.tn, c.tp + c.fp + c.fn + c.tn),
  };
}

/** Scales each stratum's sampled counts to its share of prod tasks. */
function weighted(): Counts {
  const out = zero();
  for (const stratum of ["word", "substrOnly", "none"] as const) {
    const c = byStratum[stratum];
    const n = c.tp + c.fp + c.fn + c.tn;
    const size = cases.strataSizes[stratum];
    if (n === 0 || size === undefined) continue;
    for (const key of ["tp", "fp", "fn", "tn"] as const) {
      out[key] += (c[key] / n) * size;
    }
  }
  return out;
}

const w = weighted();
const summary = {
  variant,
  cases: cases.uiDetector.length,
  sample: metrics(all),
  sampleExcludingUnclear: metrics(clearOnly),
  byStratum: {
    word: byStratum.word,
    substrOnly: byStratum.substrOnly,
    none: byStratum.none,
  },
  prodWeighted: {
    precision: w.tp / (w.tp + w.fp),
    recall: w.tp / (w.tp + w.fn),
    specificity: w.tn / (w.tn + w.fp),
    falsePositiveRate: w.fp / (w.tn + w.fp),
  },
};
writeJson(join(outDir, "summary.json"), summary);
writeJson(join(flowDir, "_state.json"), {
  metrics: [{ id: "correct", label: "Correct", kind: "binary" }],
  perf_fields: [],
});

const pct = (value: number | null) => (value === null ? "n/a" : `${(value * 100).toFixed(1)}%`);
const s = summary.sample;
console.log(
  `[${variant}] n=${summary.cases} precision ${pct(s.precision.value)} recall ${pct(s.recall.value)} specificity ${pct(s.specificity.value)} FPR ${pct(s.falsePositiveRate.value)}`,
);
console.log(
  `[${variant}] prod-weighted: precision ${pct(summary.prodWeighted.precision)} recall ${pct(summary.prodWeighted.recall)} specificity ${pct(summary.prodWeighted.specificity)}`,
);
