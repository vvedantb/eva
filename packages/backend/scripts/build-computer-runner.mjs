import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { checkBuildTypes } from "./check-build-types.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
checkBuildTypes(`${root}computer-runner/tsconfig.json`);

const { outputFiles } = await esbuild.build({
  absWorkingDir: root,
  entryPoints: ["computer-runner/index.ts"],
  bundle: true,
  minify: true,
  platform: "node",
  target: "node24",
  format: "esm",
  banner: { js: "import{createRequire}from'node:module';const require=createRequire(import.meta.url);" },
  write: false,
  define: { RUNNER_VERSION: '"__RUNNER_VERSION__"' },
});
const code = outputFiles[0].text;
const version = createHash("sha256").update(code).digest("hex").slice(0, 12);

const out = `${root}convex/_computers/`;
mkdirSync(out, { recursive: true });
writeFileSync(
  `${out}runnerVersion.generated.ts`,
  `export const COMPUTER_RUNNER_VERSION = ${JSON.stringify(version)};\n`,
);
writeFileSync(
  `${out}runnerScript.generated.ts`,
  `export const COMPUTER_RUNNER_SCRIPT = ${JSON.stringify(code.replace("__RUNNER_VERSION__", version))};\n`,
);
console.log(`Computer runner ${version}: ${code.length} bytes`);
