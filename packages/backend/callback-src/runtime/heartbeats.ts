import {
  HEARTBEAT_ABSOLUTE_MAX_FAILURES,
  HEARTBEAT_FATAL_BURST,
  HEARTBEAT_FATAL_SLOW_COUNT,
  HEARTBEAT_FATAL_SLOW_WINDOW_MS,
  READY_FILE,
  SCRIPT_STARTED_AT,
  STREAMING_ENTITY_ID,
} from "../config.js";
import {
  callStreamingHeartbeat,
  callStreamingHeartbeatTouch,
} from "../http/convexClient.js";
import {
  markLastComplete,
  parseStreamEvent,
  updateThinkingStep,
} from "../parse/canonical.js";
import { buildClaudeStartupStep } from "../session/claudeSession.js";
import { log } from "../utils.js";
import { writeFileSync } from "fs";
import { freemem, loadavg } from "os";
import { callbackState as S } from "./state.js";
import { flushBackgroundShellQueue } from "./backgroundShells.js";
import { serializeSteps } from "../parse/stepBudget.js";
import {
  EVENT_LOOP_STALL_LOG_MS,
  measureTickStallMs,
} from "./eventLoopStall.js";
import { persistTurnWork } from "./turnPersist.js";
import {
  canSendTurnHeartbeat,
  decideTurnLeaseExit,
  getLeaseTerminalReason,
  getTurnOwnership,
} from "./turnLease.js";

let flushInterval: ReturnType<typeof setInterval> | null = null;
let heartbeatInterval: ReturnType<typeof setInterval> | null = null;
let activeFlush: Promise<void> | null = null;
let flushRequested = false;
let forceRequested = false;
let lastSentShape = "";

const TEXT_ONLY_SEND_INTERVAL_MS = 1_000;

let heartbeatChain: Promise<void> = Promise.resolve();

/**
 * Sends heartbeats one at a time. The flush loop, the ping and finalization
 * each send; two in flight wrote the same `streamingActivity` row at once
 * and conflicted on the server.
 */
function oneAtATime<T>(send: () => Promise<T>): Promise<T> {
  const next = heartbeatChain.then(send, send);
  heartbeatChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function streamingShape(): string {
  const complete = S.accumulatedSteps.filter(
    (step) => step.status === "complete",
  ).length;
  return [
    S.accumulatedSteps.length,
    complete,
    S.transientThinkingStep?.label ?? "",
    S.pendingQuestionData,
  ].join("|");
}

function ownsHeartbeatLease(): boolean {
  return canSendTurnHeartbeat(getTurnOwnership());
}

export function buildStreamingPayload(): string {
  return serializeSteps(
    S.transientThinkingStep
      ? [...S.accumulatedSteps, S.transientThinkingStep]
      : S.accumulatedSteps,
  );
}

function markHeartbeatSuccess(payload: string): void {
  S.lastSentPayload = payload;
  lastSentShape = streamingShape();
  S.lastSentContent = S.currentStreamedContent;
  S.lastStreamingSentAt = Date.now();
  if (S.consecutiveHeartbeatFailures > 0) {
    console.error(
      "Heartbeat recovered after " +
        S.consecutiveHeartbeatFailures +
        " consecutive failures",
    );
  }
  S.consecutiveHeartbeatFailures = 0;
  S.heartbeatFailureStreakStartedAt = 0;
}

function noteHeartbeatFailure(error: Error | string): void {
  const message = error instanceof Error ? error.message : String(error);
  S.consecutiveHeartbeatFailures++;
  if (S.consecutiveHeartbeatFailures === 1) {
    S.heartbeatFailureStreakStartedAt = Date.now();
  }
  log(
    "Heartbeat failed (consecutive: " +
      S.consecutiveHeartbeatFailures +
      "): " +
      message,
  );
  if (
    S.consecutiveHeartbeatFailures === 2 ||
    S.consecutiveHeartbeatFailures === 4
  ) {
    log(
      "[streaming-heartbeat] degraded: " +
        S.consecutiveHeartbeatFailures +
        " consecutive post-retry failures (burstFatal>=" +
        HEARTBEAT_FATAL_BURST +
        " or slowFatal>=" +
        HEARTBEAT_FATAL_SLOW_COUNT +
        " over " +
        HEARTBEAT_FATAL_SLOW_WINDOW_MS +
        "ms)",
    );
  }
  if (S.fatalHeartbeatErrorMessage) {
    return;
  }
  const streakAge =
    S.heartbeatFailureStreakStartedAt > 0
      ? Date.now() - S.heartbeatFailureStreakStartedAt
      : 0;
  const burstFatal = S.consecutiveHeartbeatFailures >= HEARTBEAT_FATAL_BURST;
  const slowFatal =
    S.consecutiveHeartbeatFailures >= HEARTBEAT_FATAL_SLOW_COUNT &&
    streakAge >= HEARTBEAT_FATAL_SLOW_WINDOW_MS;
  const absoluteFatal =
    S.consecutiveHeartbeatFailures >= HEARTBEAT_ABSOLUTE_MAX_FAILURES;
  if (burstFatal || slowFatal || absoluteFatal) {
    S.fatalHeartbeatErrorMessage =
      "Lost streaming heartbeat after " +
      String(S.consecutiveHeartbeatFailures) +
      " consecutive failures: " +
      message;
    log(S.fatalHeartbeatErrorMessage);
  }
}

async function sendStreamingHeartbeatUpdate(payload: string): Promise<boolean> {
  if (!ownsHeartbeatLease()) return true;
  try {
    await oneAtATime(() =>
      callStreamingHeartbeat(
        STREAMING_ENTITY_ID ?? "",
        payload,
        S.currentStreamedContent,
        S.pendingQuestionData || undefined,
      ),
    );
    markHeartbeatSuccess(payload);
    return true;
  } catch (error) {
    noteHeartbeatFailure(error instanceof Error ? error : String(error));
    return false;
  }
}

async function flushStreamingPass(force: boolean): Promise<void> {
  if (!ownsHeartbeatLease()) {
    void flushBackgroundShellQueue();
    return;
  }

  let hasNew = false;
  if (S.rawOutput.length > S.lastProcessed) {
    const pending = S.rawOutput.slice(S.lastProcessed);
    const lastNewline = pending.lastIndexOf("\n");
    if (lastNewline >= 0) {
      S.lastProcessed += lastNewline + 1;
      for (const line of pending.slice(0, lastNewline).split("\n")) {
        const clean = line.trim();
        if (!clean) continue;
        if (parseStreamEvent(clean)) {
          hasNew = true;
          S.parsedStreamEventCount++;
        }
      }
    }
  }

  const payload = buildStreamingPayload();
  const contentChanged = S.currentStreamedContent !== S.lastSentContent;
  const activityChanged = payload !== S.lastSentPayload;
  if (hasNew || contentChanged || activityChanged) {
    if (
      force ||
      streamingShape() !== lastSentShape ||
      Date.now() - S.lastStreamingSentAt >= TEXT_ONLY_SEND_INTERVAL_MS
    ) {
      await sendStreamingHeartbeatUpdate(payload);
    }
  } else if (
    S.inFlightToolUses > 0 &&
    Date.now() - S.lastStreamingSentAt > 15_000
  ) {
    const entityId = STREAMING_ENTITY_ID ?? "";
    if (entityId) {
      await oneAtATime(() => callStreamingHeartbeatTouch(entityId));
      S.lastStreamingSentAt = Date.now();
    }
  }

  void flushBackgroundShellQueue();
}

async function drainRequestedFlushes(): Promise<void> {
  S.flushInProgress = true;
  try {
    do {
      const force = forceRequested;
      flushRequested = false;
      forceRequested = false;
      await flushStreamingPass(force);
    } while (flushRequested);
  } finally {
    S.flushInProgress = false;
  }
}

/**
 * Coalesces concurrent parser flushes into one drain that every caller can
 * await. A result event can arrive while an earlier heartbeat is still in
 * flight; returning early in that case let finalization serialize the turn
 * before its last tool events were parsed, and live updates could disappear.
 * `force` skips the text throttle: the final flush of a turn must send.
 */
export function flushStreaming(
  options: { force?: boolean } = {},
): Promise<void> {
  flushRequested = true;
  if (options.force) forceRequested = true;
  if (activeFlush) return activeFlush;

  const flush = drainRequestedFlushes();
  activeFlush = flush;
  const clearActiveFlush = () => {
    if (activeFlush === flush) activeFlush = null;
  };
  void flush.then(clearActiveFlush, clearActiveFlush);
  return flush;
}

const PING_STUCK_MS = 45_000;

async function heartbeatPing(): Promise<void> {
  if (!ownsHeartbeatLease()) return;
  if (
    S.pingInProgress &&
    S.pingStartedAt > 0 &&
    Date.now() - S.pingStartedAt < PING_STUCK_MS
  ) {
    return;
  }
  if (S.pingInProgress) {
    console.warn(
      "[streaming-heartbeat] pingInProgress stuck past timeout, resetting",
    );
    S.pingInProgress = false;
  }
  if (Date.now() - S.lastStreamingSentAt < 10000) return;
  S.pingInProgress = true;
  S.pingStartedAt = Date.now();
  try {
    if (S.waitingForFirstAssistantEvent) {
      const startupStep = buildClaudeStartupStep();
      updateThinkingStep(startupStep.label, startupStep.detail);
      await sendStreamingHeartbeatUpdate(buildStreamingPayload());
      return;
    }
    if (S.transientThinkingStep) {
      await sendStreamingHeartbeatUpdate(buildStreamingPayload());
      return;
    }
    const entityId = STREAMING_ENTITY_ID ?? "";
    if (!entityId) return;
    await oneAtATime(() => callStreamingHeartbeatTouch(entityId));
    S.lastStreamingSentAt = Date.now();
    S.consecutiveHeartbeatFailures = 0;
    S.heartbeatFailureStreakStartedAt = 0;
  } catch (error) {
    noteHeartbeatFailure(error instanceof Error ? error : String(error));
  } finally {
    S.pingInProgress = false;
    S.pingStartedAt = 0;
  }
}

async function initialHeartbeat(): Promise<void> {
  if (!ownsHeartbeatLease()) {
    log("initialHeartbeat skipped: daemon is waiting to claim a turn");
    return;
  }
  const startedAt = Date.now();
  let attempt = 0;
  while (attempt <= 1) {
    try {
      const payload = buildStreamingPayload();
      await callStreamingHeartbeat(
        STREAMING_ENTITY_ID ?? "",
        payload,
        S.currentStreamedContent,
        S.pendingQuestionData || undefined,
      );
      markHeartbeatSuccess(payload);
      log(
        "initialHeartbeat succeeded in " +
          String(Date.now() - startedAt) +
          "ms attempts=" +
          String(attempt + 1),
      );
      return;
    } catch (e) {
      attempt++;
      if (attempt > 1) throw e;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

const HEARTBEAT_TICK_MS = 10_000;
let lastHeartbeatTickAt = 0;

function logEventLoopStall(now: number): void {
  const stalledMs = measureTickStallMs({
    previousTickAt: lastHeartbeatTickAt,
    now,
    intervalMs: HEARTBEAT_TICK_MS,
    toleranceMs: EVENT_LOOP_STALL_LOG_MS,
  });
  lastHeartbeatTickAt = now;
  if (stalledMs === 0) return;
  const mb = (bytes: number): string => String(Math.round(bytes / 1024 / 1024));
  const memory = process.memoryUsage();
  log(
    "event loop stalled for " +
      stalledMs +
      "ms (rss=" +
      mb(memory.rss) +
      "MB heapUsed=" +
      mb(memory.heapUsed) +
      "MB freemem=" +
      mb(freemem()) +
      "MB loadavg=" +
      loadavg()
        .map((n) => n.toFixed(2))
        .join(",") +
      ")",
  );
}

export function startStreamingLoops(): void {
  flushInterval = setInterval(() => {
    void flushStreaming().then(enforceTurnLease);
  }, 150);
  lastHeartbeatTickAt = Date.now();
  heartbeatInterval = setInterval(() => {
    logEventLoopStall(Date.now());
    void heartbeatPing().then(enforceTurnLease);
  }, HEARTBEAT_TICK_MS);
}

export async function stopStreamingLoops(): Promise<void> {
  if (S.streamingLoopsStopped) return;
  S.streamingLoopsStopped = true;
  if (flushInterval) clearInterval(flushInterval);
  if (heartbeatInterval) clearInterval(heartbeatInterval);
  await flushStreaming({ force: true });
}

const LEASE_EXIT_GRACE_MS = 500;
let leaseExitScheduled = false;

function enforceTurnLease(): boolean {
  const decision = decideTurnLeaseExit({
    terminalReason: getLeaseTerminalReason(),
    exitScheduled: leaseExitScheduled,
  });
  if (decision.action === "continue") return false;
  if (decision.action === "wait") return true;
  leaseExitScheduled = true;
  log("exiting: turn lease terminal (" + decision.reason + ")");
  if (flushInterval) clearInterval(flushInterval);
  if (heartbeatInterval) clearInterval(heartbeatInterval);
  S.streamingLoopsStopped = true;
  if (decision.reason !== "superseded") {
    log(
      "persisting turn work before lease-terminal exit (" +
        decision.reason +
        ")",
    );
    persistTurnWork();
  }
  setTimeout(() => process.exit(0), LEASE_EXIT_GRACE_MS).unref();
  return true;
}

export async function setFinalizingState(): Promise<boolean> {
  markLastComplete();
  S.lastStepType = "thinking";
  try {
    await sendStreamingHeartbeatUpdate(buildStreamingPayload());
  } catch {
  }
  return enforceTurnLease();
}

export async function runPreflightHeartbeat(): Promise<boolean> {
  try {
    await initialHeartbeat();
    try {
      writeFileSync(READY_FILE, String(Date.now()));
      log(
        "ready file written after " +
          String(Date.now() - SCRIPT_STARTED_AT) +
          "ms",
      );
    } catch {
    }
    return true;
  } catch (error) {
    console.error("Callback preflight failed:", String(error));
    return false;
  }
}
