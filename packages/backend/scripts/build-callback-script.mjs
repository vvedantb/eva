import * as esbuild from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { checkBuildTypes } from "./check-build-types.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const backendRoot = join(__dirname, "..");
const entry = join(backendRoot, "callback-src/index.ts");
const outputRoot = process.env.EVA_BENCH_BUILD_DIR || backendRoot;
const outJs = join(outputRoot, "callback-src/.build/bundle.js");
const outTs = join(
  outputRoot,
  "convex/_sandbox_runtime/callbackScript.generated.ts",
);
const convexBrowserEntryWithoutWs = join(
  backendRoot,
  "node_modules/convex/dist/esm/browser/index.js",
);
const callbackTsconfig = join(backendRoot, "callback-src/tsconfig.json");

checkBuildTypes(callbackTsconfig);

mkdirSync(dirname(outJs), { recursive: true });
mkdirSync(dirname(outTs), { recursive: true });

await esbuild.build({
  absWorkingDir: join(backendRoot, "../.."),
  entryPoints: [entry],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  alias: { "convex/browser": convexBrowserEntryWithoutWs },
  outfile: outJs,
  logLevel: "info",
});

const bundled = readFileSync(outJs, "utf8");
const escaped = bundled
  .replace(/\\/g, "\\\\")
  .replace(/`/g, "\\`")
  .replace(/\$/g, "\\$");

writeFileSync(
  outTs,
  `"use node";\n\nexport const CALLBACK_SCRIPT = \`${escaped}\`.trim();\n`,
  "utf8",
);

console.log("Wrote", outTs, "(" + bundled.length, "bytes bundled)");
