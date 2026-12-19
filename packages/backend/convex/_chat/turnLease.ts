import { TURN_BACKSTOP_MS } from "@eva/shared/agentTurnLimits";
import type { TurnState } from "../validators";

export type TerminalTurnState = "done" | "error" | "cancelled";

export const TURN_STARTUP_LEASE_MS = 15 * 60 * 1000;
export const TURN_RUNNING_LEASE_MS = 2 * 60 * 1000;
export const TURN_FINALIZING_LEASE_MS = 10 * 60 * 1000;

export const TURN_SILENT_ALIVE_GRACE_MS = 10 * 60 * 1000;

export type ExpiredTurnLeaseCause =
  | "sandbox_stopped"
  | "process_dead"
  | "silent_timeout";

export type ExpiredTurnLeaseDecision =
  | { action: "grace" }
  | { action: "finalize"; cause: ExpiredTurnLeaseCause };

export function expiredTurnLeaseDecision(input: {
  liveness: { alive: boolean; reason: string } | null;
  silentSince: number | undefined;
  now: number;
}): ExpiredTurnLeaseDecision {
  if (input.liveness === null) {
    return { action: "finalize", cause: "process_dead" };
  }
  if (input.liveness.reason === "sandbox_not_started") {
    return { action: "finalize", cause: "sandbox_stopped" };
  }
  if (!input.liveness.alive) {
    return { action: "finalize", cause: "process_dead" };
  }
  if (
    input.silentSince !== undefined &&
    input.now - input.silentSince >= TURN_SILENT_ALIVE_GRACE_MS
  ) {
    return { action: "finalize", cause: "silent_timeout" };
  }
  return { action: "grace" };
}

export function isTerminalTurnState(
  state: TurnState,
): state is TerminalTurnState {
  return state === "done" || state === "error" || state === "cancelled";
}

export function canTransitionTurn(from: TurnState, to: TurnState): boolean {
  switch (from) {
    case "staged":
      return true;
    case "launching":
      return (
        to === "launching" ||
        to === "running" ||
        to === "finalizing" ||
        isTerminalTurnState(to)
      );
    case "running":
      return (
        to === "running" ||
        to === "finalizing" ||
        isTerminalTurnState(to)
      );
    case "finalizing":
      return to === "finalizing" || isTerminalTurnState(to);
    case "done":
    case "error":
    case "cancelled":
      return false;
  }
}

export function turnLeaseDurationMs(state: TurnState): number {
  switch (state) {
    case "staged":
    case "launching":
      return TURN_STARTUP_LEASE_MS;
    case "running":
      return TURN_RUNNING_LEASE_MS;
    case "finalizing":
      return TURN_FINALIZING_LEASE_MS;
    case "done":
    case "error":
    case "cancelled":
      return 0;
  }
}

export function turnLeaseExpiry(input: {
  state: TurnState;
  turnStartedAt: number;
  now: number;
}): number {
  return Math.min(
    input.now + turnLeaseDurationMs(input.state),
    input.turnStartedAt + TURN_BACKSTOP_MS,
  );
}

export function turnExceededAbsoluteLimit(
  turnStartedAt: number,
  now: number,
): boolean {
  return now >= turnStartedAt + TURN_BACKSTOP_MS;
}

export function isStreamingActivityStale(
  streaming: { lastUpdatedAt?: number } | null,
  now = Date.now(),
): boolean {
  return (
    streaming === null ||
    now - (streaming.lastUpdatedAt ?? 0) > TURN_RUNNING_LEASE_MS
  );
}

export function shouldWriteTurnLeaseRenewal(input: {
  currentState: TurnState;
  nextState: TurnState;
  leaseExpiresAt: number;
  now: number;
  durationMs: number;
}): boolean {
  if (input.currentState !== input.nextState) return true;
  if (input.durationMs <= 0) return true;
  return input.leaseExpiresAt - input.now <= input.durationMs / 2;
}
