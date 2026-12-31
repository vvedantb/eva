"use node";

import { redactSecrets } from "@eva/shared/redactSecrets";
import type { SandboxHandle } from "../_sandbox/provider";
import { sleep } from "../_shared/async";
import {
  CONVEX_AUTH_ENV_MISSING_LOG_LINE,
  CONVEX_FUNCTIONS_READY_LOG_LINE,
  CONVEX_PUSH_STARTED_LOG_LINE,
  CONVEX_SCHEMA_INVALID_LOG_LINE,
} from "./convexLocalBackend";
import { errorMessage, execHandle } from "./helpers";
import { isSandboxGoneError } from "./sandboxErrors";

const POLL_INTERVAL_MS = 5_000;
export const CONVEX_READY_TIMEOUT_MS = 360_000;
const LOG_TAIL_LINES = 40;

export type ConvexReadiness =
  | { kind: "ready"; waitedMs: number }
  | { kind: "authEnvMissing" }
  | { kind: "sandboxStopped" }
  | { kind: "notReady"; detail: string };

const PUSH_EVENTS = [
  CONVEX_PUSH_STARTED_LOG_LINE,
  CONVEX_SCHEMA_INVALID_LOG_LINE,
  CONVEX_AUTH_ENV_MISSING_LOG_LINE,
].join("|");

function probeScript(indexes: number[], stopOnMissingAuthEnv: boolean): string {
  const logs = indexes.map((i) => `/tmp/bg-${i}.log`).join(" ");
  return [
    "running() {",
    `  case "$(grep -aoE "${PUSH_EVENTS}" "$1" 2>/dev/null | tail -n 1)" in`,
    `    ""|"${CONVEX_PUSH_STARTED_LOG_LINE}") [ "$state" = ready ] && state=waiting ;;`,
    `    *) [ "$state" = exited ] || state=pushFailed ;;`,
    "  esac",
    "}",
    "state=ready",
    ...indexes.map(
      (i) =>
        `grep -q "${CONVEX_FUNCTIONS_READY_LOG_LINE}" /tmp/bg-${i}.log 2>/dev/null || case "$(cat /tmp/bg-${i}.exit 2>/dev/null)" in 0) ;; "") running /tmp/bg-${i}.log ;; *) state=exited ;; esac`,
    ),
    ...(stopOnMissingAuthEnv
      ? [
          `case "$state" in waiting|pushFailed) grep -qF "${CONVEX_AUTH_ENV_MISSING_LOG_LINE}" ${logs} 2>/dev/null && state=authEnvMissing ;; esac`,
        ]
      : []),
    "echo $state",
  ].join("\n");
}

async function readLogTails(handle: SandboxHandle, indexes: number[]): Promise<string> {
  try {
    const script = indexes
      .map((i) => `echo "== /tmp/bg-${i}.log =="; tail -n ${LOG_TAIL_LINES} /tmp/bg-${i}.log 2>/dev/null`)
      .join("; ");
    return redactSecrets(await execHandle(handle, `${script}; true`, 10, "/"));
  } catch (error) {
    return `The logs could not be read: ${redactSecrets(errorMessage(error, "read failed"))}`;
  }
}

/**
 * Waits until each Convex background command just launched (`indexes`, as in
 * `/tmp/bg-<index>.log`) has pushed its functions. A launch empties the log and
 * removes the exit file, so an earlier run never counts. A one-shot command
 * that exited 0 is ready; any other exit ends the wait. `stillWanted` is asked
 * before each exec, because an exec resumes a stopped VM. With
 * `stopOnMissingAuthEnv` the wait also ends when the push needs an env var that
 * the caller's own commands may set, so waiting cannot help. `stopOnFailedPush`
 * is asked before each probe: while it says true, a push that failed and is not
 * being retried ends the wait, although `convex dev` still runs. Say false
 * while other commands can still fix the push.
 */
export async function waitForConvexReady(
  handle: SandboxHandle,
  indexes: number[],
  stillWanted: () => Promise<boolean>,
  options: {
    timeoutMs?: number;
    stopOnMissingAuthEnv?: boolean;
    stopOnFailedPush?: () => Promise<boolean>;
  } = {},
): Promise<ConvexReadiness> {
  const startedAt = Date.now();
  const probe = probeScript(indexes, options.stopOnMissingAuthEnv === true);
  const timeoutMs = options.timeoutMs ?? CONVEX_READY_TIMEOUT_MS;
  let reason = `Convex dev was not ready after ${Math.round(timeoutMs / 1000)} seconds.`;
  while (Date.now() - startedAt < timeoutMs) {
    const [wanted, stopOnFailedPush] = await Promise.all([
      stillWanted(),
      options.stopOnFailedPush?.() ?? false,
    ]);
    if (!wanted) return { kind: "sandboxStopped" };
    try {
      const state = (await execHandle(handle, probe, 10, "/")).trim();
      if (state === "ready") return { kind: "ready", waitedMs: Date.now() - startedAt };
      if (state === "authEnvMissing") return { kind: "authEnvMissing" };
      if (state === "pushFailed" && stopOnFailedPush) {
        reason = "Convex functions failed to push. A later push can still succeed.";
        break;
      }
      if (state === "exited") {
        reason = "Convex dev stopped before it was ready.";
        break;
      }
    } catch (error) {
      if (isSandboxGoneError(error)) return { kind: "sandboxStopped" };
      console.log(
        `[sandbox] waitForConvexReady: probe failed, retrying: ${redactSecrets(errorMessage(error, "probe failed"))}`,
      );
    }
    await sleep(POLL_INTERVAL_MS);
  }
  if (!(await stillWanted())) return { kind: "sandboxStopped" };
  return { kind: "notReady", detail: `${reason}\n${await readLogTails(handle, indexes)}` };
}
