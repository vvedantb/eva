import { availableParallelism } from "node:os";
import { existsSync, readdirSync } from "node:fs";

const version = "1.4.4";
const [suite, ...args] = process.argv.slice(2);
const windows = process.platform === "win32";
const bun = windows && Bun.version !== version
  ? [process.execPath, "x", `bun@${version}`]
  : [process.execPath];
const test = ["test", "--timings=test-timings.json"];
const workers = Math.min(4, availableParallelism());

function run(cmd, cwd = process.cwd()) {
  return Bun.spawn(cmd, { cwd, stdout: "inherit", stderr: "inherit", stdin: "inherit" }).exited;
}

async function checkAll(jobs) {
  const statuses = await Promise.all(jobs);
  return statuses.find(code => code !== 0) ?? 0;
}

function scriptTests() {
  const files = ["scripts", "scripts/oxlint"].flatMap(dir =>
    readdirSync(dir).filter(file => file.endsWith(".test.mjs")).map(file => dir + "/" + file),
  );
  if (!files.length) throw new Error("No script tests found");
  return run(["node", "--test", ...args, ...files]);
}

if (suite === "scripts") {
  process.exitCode = await scriptTests();
} else if (suite === "all") {
  process.exitCode = await checkAll([
    run([process.execPath, "run", "test", ...args], "packages/backend"),
    run([process.execPath, "run", "test", ...args], "apps/web"),
    scriptTests(),
  ]);
} else if (!windows || suite !== "backend") {
  process.exitCode = await run([...bun, ...test, `--parallel=${workers}`, ...args]);
} else {
  const linux = [
    "callback-src/tests/claimedTurnLifecycle.test.ts",
    "callback-src/tests/daemonProcess.test.ts",
    "callback-src/tests/sessionResume.test.ts",
    "callback-src/tests/turnCheckpoint.test.ts",
    "callback-src/tests/turnPersist.test.ts",
    "tests/agentCliPathContract.test.ts",
    "tests/daemonPidReuseContract.test.ts",
    "tests/ghShim.test.ts",
    "tests/gitCredentialHelperCache.test.ts",
    "tests/killEntityRunnerContract.test.ts",
    "tests/linkedRepos.test.ts",
    "tests/overlappingJobs.test.ts",
    "tests/pinnedCliResolution.test.ts",
    "tests/projectPreviewDataSync.test.ts",
    "tests/recordingHelper.test.ts",
    "tests/resumeKeepsUserBranch.test.ts",
    "tests/rewrittenBranchPublish.test.ts",
    "tests/sandboxDiskFullWrite.test.ts",
    "tests/sandboxPackageManagerContract.test.ts",
    "tests/typecheckCommand.test.ts",
    "tests/watchConvexReadiness.test.ts",
  ];
  for (const file of linux) {
    if (!existsSync(file)) throw new Error(`Missing Linux test: ${file}`);
  }

  const launch = `
    set -eu
    export PATH="$HOME/.bun/bin:/usr/local/bin:/usr/bin:/bin"
    for tool in git jq flock setsid pgrep cksum node; do
      command -v "$tool" >/dev/null || { echo "Install $tool in WSL to run Eva's sandbox tests." >&2; exit 1; }
    done
    if [ "$(bun --version 2>/dev/null)" = "${version}" ]; then exec bun "$@"; fi
    runner=$(cd "$HOME" && npx --yes --prefer-offline --package=bun@${version} -c 'command -v bun')
    exec "$runner" "$@"
  `;
  const native = [...bun, ...test, `--parallel=${workers}`];
  const wsl = ["wsl.exe", "--exec", "bash", "-c", launch, "eva-tests", ...test, "--parallel=4"];
  if (args.length) {
    process.exitCode = await run([...wsl, ...args.map(arg => existsSync(arg) ? arg.replaceAll("\\", "/") : arg)]);
  } else {
    process.exitCode = await checkAll([
      run([...wsl, ...linux.map(file => "./" + file)]),
      run([...native, ...linux.map(file => "--path-ignore-patterns=" + file)]),
    ]);
  }
}
