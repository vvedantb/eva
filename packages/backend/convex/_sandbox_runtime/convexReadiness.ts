"use node";

import { redactSecrets } from "@eva/shared/redactSecrets";
import type { SandboxHandle } from "../_sandbox/provider";
import { sleep } from "../_shared/async";
import {
  CONVEX_AUTH_ENV_MISSING_LOG_LINE,
  CONVEX_FUNCTIONS_READY_LOG_LINE,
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

function probeScript(indexes: number[]): string {
  return [
    "state=ready",
    ...indexes.map(
      (i) =>
        `grep -q "${CONVEX_FUNCTIONS_READY_LOG_LINE}" /tmp/bg-${i}.log 2>/dev/null || case "$(cat /tmp/bg-${i}.exit 2>/dev/null)" in 0) ;; "") [ "$state" = exited ] || state=waiting ;; *) state=exited ;; esac`,
    ),
    `[ "$state" = waiting ] && grep -qF "${CONVEX_AUTH_ENV_MISSING_LOG_LINE}" ${indexes.map((i) => `/tmp/bg-${i}.log`).join(" ")} 2>/dev/null && state=authEnvMissing`,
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
 * the caller's own commands may set, so waiting cannot help.
 */
export async function waitForConvexReady(
  handle: SandboxHandle,
  indexes: number[],
  stillWanted: () => Promise<boolean>,
  options: { timeoutMs?: number; stopOnMissingAuthEnv?: boolean } = {},
): Promise<ConvexReadiness> {
  const startedAt = Date.now();
  const timeoutMs = options.timeoutMs ?? CONVEX_READY_TIMEOUT_MS;
  let reason = `Convex dev was not ready after ${Math.round(timeoutMs / 1000)} seconds.`;
  while (Date.now() - startedAt < timeoutMs) {
    if (!(await stillWanted())) return { kind: "sandboxStopped" };
    try {
      const state = (await execHandle(handle, probeScript(indexes), 10, "/")).trim();
      if (state === "ready") return { kind: "ready", waitedMs: Date.now() - startedAt };
      if (state === "authEnvMissing" && options.stopOnMissingAuthEnv === true) {
        return { kind: "authEnvMissing" };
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
