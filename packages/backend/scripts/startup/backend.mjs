import { strict as assert } from "node:assert";
import { execFileSync, execSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { benchOptions, writeReport } from "./report.mjs";

const backend = fileURLToPath(new URL("../../", import.meta.url));
const suites = {
  requests: {
    "reviews.firstPage": [10, 25],
    "reviews.fullList": [25, 60],
    "reviews.overview": [12, 40],
    "reviews.revisit": [1, 5],
    "mcp.ping": [3, 10],
    "mcp.initialize": [5, 15],
    "mcp.direct": [8, 25],
    "mcp.list": [30, 70],
    "mcp.search": [15, 40],
    "mcp.catalogKiB": [150, 150],
  },
  builds: {
    "build.commentsFull": [4000, 8000],
    "build.commentsCached": [300, 600],
    "build.commentsInputs": [1900, 1900],
    "build.callback": [900, 1800],
    "build.annotation": [800, 1600],
    "build.runner": [2000, 4000],
  },
};
const { suite } = benchOptions(Object.keys(suites));
const limits = suite ? suites[suite] : { ...suites.requests, ...suites.builds };

function measureRequests(dir, data) {
  const samples = join(dir, "mcp.json");
  execSync("bun test ./loadtest/mcp.bench.ts", {
    cwd: backend, stdio: "pipe", env: { ...process.env, EVA_MCP_SAMPLES: samples },
  });
  const reviews = join(dir, "reviews.json");
  execSync("bun test ./loadtest/reviews.bench.ts", {
    cwd: backend, stdio: "pipe", env: { ...process.env, EVA_REVIEW_SAMPLES: reviews },
  });
  const schema = z.record(z.string(), z.array(z.number()));
  for (const file of [samples, reviews]) {
    for (const [key, values] of Object.entries(schema.parse(JSON.parse(readFileSync(file, "utf8"))))) {
      assert.equal(values.length, key === "mcp.catalogKiB" ? 1 : 20, key);
      data.set(key, values);
    }
  }
}

function measureBuilds(dir, data) {
  function build(script, ...args) {
    const start = performance.now();
    const output = execFileSync(process.execPath, ["scripts/build-" + script + ".mjs", ...args], {
      cwd: backend, stdio: "pipe", encoding: "utf8", timeout: 60000,
      env: { ...process.env, EVA_BENCH_BUILD_DIR: dir },
    });
    return { output, ms: performance.now() - start };
  }

  const inputs = [];
  data.set("build.commentsFull", Array.from({ length: 3 }, () => {
    const { output, ms } = build("comments-ui", "--force");
    assert.match(output, /KiB gzip/);
    const count = Number(output.match(/comments-ui: inputs (\d+)/)?.[1]);
    assert.ok(count > 0, "Missing comments module count");
    inputs.push(count);
    return ms;
  }));
  data.set("build.commentsInputs", [Math.max(...inputs)]);
  data.set("build.commentsCached", Array.from({ length: 5 }, () => {
    const { output, ms } = build("comments-ui");
    assert.match(output, /comments-ui: unchanged/);
    return ms;
  }));

  for (const [name, script, config, artifact] of [
    ["callback", "callback-script", "callback-src", "convex/_sandbox_runtime/callbackScript.generated.ts"],
    ["annotation", "annotation-script", "preview-annotation-src", "convex/_sandbox_runtime/previewAnnotationScript.generated.ts"],
    ["runner", "bench-runner", "bench", "eva-bench-runner.mjs"],
  ]) {
    build(script);
    assert.ok(statSync(join(dir, "node_modules/.cache/eva-build", config + ".tsbuildinfo")).size);
    data.set("build." + name, Array.from({ length: 3 }, () => build(script).ms));
    assert.ok(statSync(join(dir, artifact)).size);
  }
}

const dir = mkdtempSync(join(tmpdir(), "eva-backend-bench-"));
try {
  mkdirSync(join(dir, "convex/_sandbox_runtime"), { recursive: true });
  const data = new Map();
  if (suite !== "builds") measureRequests(dir, data);
  if (suite !== "requests") measureBuilds(dir, data);
  writeReport(data, limits, [
    "### Eva Reviews, MCP and build benchmarks", "",
    "20 local samples for Reviews (mock GitHub) and MCP. Builds include Node startup. Times in ms except catalog KiB and module count.", "",
  ]);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
