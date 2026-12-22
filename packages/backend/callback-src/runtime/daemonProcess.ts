import { readFileSync, unlinkSync, writeFileSync } from "fs";
import {
  CALLBACK_SCRIPT_FP,
  DAEMON_OPTS_SIG,
  ENTITY_ID,
  ENTITY_ID_FIELD,
} from "../config.js";
import type { DaemonPaths } from "../providers/daemonPaths.js";
import { refreshDaemonGithubTokenFromEnv } from "../providers/githubToken.js";
import type { JsonValue } from "../types.js";
import { log } from "../utils.js";
import { runPreflightHeartbeat } from "./heartbeats.js";

const CALLBACK_FINGERPRINT_PATH = "/tmp/eva-callback-fp";

export const DAEMON_CLAIM_POLL_TIMING = {
  idleExitMs: 45 * 60 * 1000,
  fencePollIntervalMs: 5000,
  fastPollIntervalMs: 50,
  busyPollIntervalMs: 250,
  idlePollIntervalMs: 1000,
  fastPollWindowMs: 30_000,
  quietBusyClaimMs: 5000,
  quietIdleClaimMs: 15_000,
} as const;

export function selectClaimPollIntervalMs(params: {
  busy: boolean;
  lastIdleActivityAtMs: number;
  now?: number;
}): number {
  if (params.busy) return DAEMON_CLAIM_POLL_TIMING.busyPollIntervalMs;
  const now = params.now ?? Date.now();
  const recentlyActive =
    now - params.lastIdleActivityAtMs <
    DAEMON_CLAIM_POLL_TIMING.fastPollWindowMs;
  return recentlyActive
    ? DAEMON_CLAIM_POLL_TIMING.fastPollIntervalMs
    : DAEMON_CLAIM_POLL_TIMING.idlePollIntervalMs;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * True when `pid` is a live CALLBACK RUNNER, not merely a live process.
 *
 * Marker files under /tmp outlive a Vercel stop/resume, but the VM reboots and
 * pid allocation restarts from 1, so a pidfile written before the stop routinely
 * names one of the services the resume spawned. `pidAlive` alone then reports a
 * rival that does not exist and this daemon exits at boot, leaving the entity
 * with no daemon at all. argv is the one thing a recycled pid cannot fake; an
 * unreadable procfs falls back to the `kill -0` verdict.
 */
export function isCallbackRunnerPid(pid: number): boolean {
  if (!pidAlive(pid)) return false;
  try {
    return readFileSync(`/proc/${pid}/cmdline`, "utf8").includes(
      "run-design.mjs",
    );
  } catch {
    return true;
  }
}

export function writeOomScoreAdj(target: "self" | number, score: string): void {
  if (target !== "self" && !target) return;
  const path =
    target === "self"
      ? "/proc/self/oom_score_adj"
      : `/proc/${target}/oom_score_adj`;
  try {
    writeFileSync(path, score);
  } catch {
  }
}

export function callbackBundleWentStale(expectedFingerprint: string): boolean {
  if (!expectedFingerprint) return false;
  try {
    return (
      readFileSync(CALLBACK_FINGERPRINT_PATH, "utf8").trim() !==
      expectedFingerprint
    );
  } catch {
    return false;
  }
}

export function callbackScriptWentStale(): boolean {
  return callbackBundleWentStale(CALLBACK_SCRIPT_FP);
}

export function readPidFromFile(pidPath: string): number {
  try {
    return Number(readFileSync(pidPath, "utf8").trim());
  } catch {
    return Number.NaN;
  }
}

export function buildEntityMutationArgs(
  entityIdField: string | undefined,
  entityId: string | undefined,
  fields: Record<string, JsonValue>,
): Record<string, JsonValue> {
  return {
    [entityIdField ?? "sessionId"]: entityId ?? "",
    ...fields,
  };
}

export function entityMutationArgs(
  fields: Record<string, JsonValue>,
): Record<string, JsonValue> {
  return buildEntityMutationArgs(ENTITY_ID_FIELD, ENTITY_ID, fields);
}

export type DaemonPidfileClaim =
  | { status: "claimed" }
  | { status: "rival_alive"; rivalPid: number };

export function claimDaemonPidfileBoot(params: {
  paths: DaemonPaths;
  entityId: string;
  optsSig: string;
  currentPid?: number;
}): DaemonPidfileClaim {
  const currentPid = params.currentPid ?? process.pid;
  const rivalPid = readPidFromFile(params.paths.pid);
  if (
    !Number.isNaN(rivalPid) &&
    rivalPid !== currentPid &&
    isCallbackRunnerPid(rivalPid)
  ) {
    return { status: "rival_alive", rivalPid };
  }
  writeFileSync(params.paths.pid, String(currentPid));
  writeFileSync(params.paths.entity, params.entityId);
  writeFileSync(params.paths.opts, params.optsSig);
  return { status: "claimed" };
}

export function cleanOwnedDaemonMarkers(params: {
  paths: DaemonPaths;
  currentPid?: number;
}): void {
  const currentPid = params.currentPid ?? process.pid;
  if (readPidFromFile(params.paths.pid) !== currentPid) return;
  const targets = [params.paths.pid, params.paths.entity, params.paths.opts];
  for (const path of targets) {
    try {
      unlinkSync(path);
    } catch {
    }
  }
}

export function cleanOwnedMarkers(paths: DaemonPaths): void {
  cleanOwnedDaemonMarkers({ paths });
}

export function startDaemonDepositionFence(params: {
  readOwnerPid: () => number;
  hasActiveWork: () => boolean;
  pollIntervalMs: number;
  log: (message: string) => void;
  logPrefix: string;
  onDeposedIdle: () => void;
}): { stop: () => void } {
  let deposedLogged = false;
  const timer = setInterval(() => {
    const owner = params.readOwnerPid();
    if (owner === process.pid) {
      deposedLogged = false;
      return;
    }
    const ownerLabel = Number.isNaN(owner) ? "none" : String(owner);
    if (params.hasActiveWork()) {
      if (!deposedLogged) {
        deposedLogged = true;
        params.log(
          `${params.logPrefix}: deposed (pidfile owner=${ownerLabel}) — exiting after active turn`,
        );
      }
      return;
    }
    params.log(
      `${params.logPrefix}: deposed (pidfile owner=${ownerLabel}) — exiting`,
    );
    params.onDeposedIdle();
  }, params.pollIntervalMs);
  timer.unref?.();
  return {
    stop: () => {
      clearInterval(timer);
    },
  };
}

export async function bootWarmDaemon(params: {
  paths: DaemonPaths;
  logPrefix: string;
  hasActiveWork: () => boolean;
  onDeposedIdle: () => void;
}): Promise<void> {
  const { paths, logPrefix } = params;
  const bootClaim = claimDaemonPidfileBoot({
    paths,
    entityId: ENTITY_ID ?? "",
    optsSig: DAEMON_OPTS_SIG,
  });
  if (bootClaim.status === "rival_alive") {
    log(
      `${logPrefix}: rival daemon pid=${bootClaim.rivalPid} already owns ${paths.pid} — exiting`,
    );
    process.exit(0);
  }
  startDaemonDepositionFence({
    readOwnerPid: () => readPidFromFile(paths.pid),
    hasActiveWork: params.hasActiveWork,
    pollIntervalMs: DAEMON_CLAIM_POLL_TIMING.fencePollIntervalMs,
    log,
    logPrefix,
    onDeposedIdle: params.onDeposedIdle,
  });
  const [preflightOk] = await Promise.all([
    runPreflightHeartbeat(),
    refreshDaemonGithubTokenFromEnv(),
  ]);
  if (!preflightOk) {
    log(`${logPrefix}: preflight failed`);
    process.exit(1);
  }
}
