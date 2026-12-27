import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { WSL_LINUX } from "../computer-runner/wslLinux.ts";
import { checkBuildTypes } from "./check-build-types.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
async function bundle(entryPoint, define) {
  const { outputFiles } = await esbuild.build({
    absWorkingDir: root,
    entryPoints: [entryPoint],
    bundle: true,
    minify: true,
    platform: "node",
    target: "node24",
    format: "esm",
    banner: { js: "import{createRequire}from'node:module';const require=createRequire(import.meta.url);" },
    write: false,
    define,
  });
  return outputFiles[0].text;
}
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

const out = `${root}convex/_computers/`;
mkdirSync(out, { recursive: true });

const SETUP_FILES = {
  windows: "windows.ps1",
  "keep-running": "keep-running.ps1",
  wsl: "wsl.sh",
  unix: "unix.sh",
};
const scripts = Object.fromEntries(
  Object.entries(SETUP_FILES).map(([name, file]) => [
    name,
    readFileSync(`${root}computer-setup/${file}`, "utf8")
      .replace(/\r\n?/g, "\n")
      .replace("__WSL_LINUX__\n", () => WSL_LINUX),
  ]),
);
writeFileSync(
  `${out}setupScripts.generated.ts`,
  `export const SETUP_SCRIPTS = ${JSON.stringify(scripts, null, 2)};\n`,
);

checkBuildTypes(`${root}computer-runner/tsconfig.json`);
const unversioned = await bundle("computer-runner/index.ts", { RUNNER_VERSION: '"__RUNNER_VERSION__"' });
const version = sha256(unversioned).slice(0, 12);
const code = unversioned.replaceAll("__RUNNER_VERSION__", version);
const loader = await bundle("computer-runner/loader.ts", {
  RUNNER_VERSION: JSON.stringify(version),
  RUNNER_SHA256: JSON.stringify(sha256(code)),
});

writeFileSync(
  `${out}runnerVersion.generated.ts`,
  `export const COMPUTER_RUNNER_VERSION = ${JSON.stringify(version)};\n`,
);
writeFileSync(
  `${out}runnerScript.generated.ts`,
  `export const COMPUTER_RUNNER_LOADER = ${JSON.stringify(loader)};\nexport const COMPUTER_RUNNER_SCRIPT = ${JSON.stringify(code)};\n`,
);

console.log(`Computer runner ${version}: ${code.length} bytes, loader ${loader.length} bytes`);
