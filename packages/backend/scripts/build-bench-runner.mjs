import * as esbuild from "esbuild";
import { mkdirSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { spawnSync } from "child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const backendRoot = join(__dirname, "..");
const benchSrc = join(backendRoot, "callback-src/bench");
const outDir = join(backendRoot, "../../benchmarks/terminal-bench/dist");
const benchTsconfig = join(benchSrc, "tsconfig.json");

const typecheck = spawnSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["tsc", "--noEmit", "-p", benchTsconfig],
  { cwd: backendRoot, encoding: "utf8", shell: process.platform === "win32" },
);
if (typecheck.status !== 0) {
  if (typecheck.stdout) process.stderr.write(typecheck.stdout);
  if (typecheck.stderr) process.stderr.write(typecheck.stderr);
  console.error("bench typecheck failed; refusing to bundle");
  process.exit(typecheck.status ?? 1);
}

mkdirSync(outDir, { recursive: true });

const shared = {
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  logLevel: "info",
};

await esbuild.build({
  ...shared,
  entryPoints: {
    "eva-bench-runner": join(benchSrc, "runner.ts"),
    "eva-mcp-stub": join(benchSrc, "mcpStub.ts"),
  },
  outdir: outDir,
  outExtension: { ".js": ".mjs" },
});

const pins = await esbuild.build({
  ...shared,
  entryPoints: [join(benchSrc, "pins.ts")],
  write: false,
  logLevel: "warning",
});
const pinsModule = await import(
  "data:text/javascript;base64," +
    Buffer.from(pins.outputFiles[0].text).toString("base64")
);
writeFileSync(
  join(outDir, "pins.json"),
  JSON.stringify(pinsModule.BENCH_PINS, null, 2) + "\n",
);

console.log("Wrote", outDir);
