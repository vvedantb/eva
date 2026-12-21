import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const backend = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const tsc = join(dirname(require.resolve("typescript/package.json")), "bin", "tsc");

export function checkBuildTypes(config) {
  const name = basename(dirname(config));
  const info = join(process.env.EVA_BENCH_BUILD_DIR || backend, "node_modules/.cache/eva-build", name + ".tsbuildinfo");
  const result = spawnSync(process.execPath, [
    tsc, "--noEmit", "--incremental", "--tsBuildInfoFile", info, "-p", config,
  ], { cwd: backend, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    console.error(name + " typecheck failed; refusing to bundle");
    process.exit(result.status ?? 1);
  }
}
