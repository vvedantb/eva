import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const platform = process.argv[2] ?? "android";
const app = platform === "android" ? "com.projectvdotuk.eva" : process.env.EVA_IOS_BUNDLE_ID;
if (!["android", "ios"].includes(platform) || !app || !/^[a-zA-Z0-9.-]+$/.test(app)) {
  throw new Error("Use android or ios with EVA_IOS_BUNDLE_ID");
}
const dir = mkdtempSync(join(tmpdir(), "eva-native-"));
try {
  const flow = join(dir, "startup.yaml");
  writeFileSync(flow, [
    "appId: " + app, "---", "- repeat:", "    times: 5", "    commands:",
    "      - stopApp", "      - launchApp:", "          clearState: false",
    "      - extendedWaitUntil:", "          visible:", "            id: .*eva-perf-(pass|fail)",
    "          timeout: 20000", "      - assertVisible:", "          id: .*eva-perf-pass",
  ].join("\n"));
  execFileSync("maestro", ["test", "--test-output-dir", dir, "--debug-output", dir, flow], {
    stdio: "inherit", shell: process.platform === "win32",
  });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
