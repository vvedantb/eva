import { TURN_ID, TURN_LEASE_GENERATION } from "../config.js";
import type { JsonObject, JsonValue } from "../types.js";
import { isJsonObject, log } from "../utils.js";

export type TurnLeaseIdentity = {
  turnId: string;
  leaseGeneration: number;
};

export type LeaseTerminalReason =
  | "unknown_turn"
  | "closed"
  | "superseded"
  | "timeout"
  | "cancelled";

export type TurnOwner = "claim" | "provider";

export type TurnOwnership =
  | { status: "idle" }
  | {
      status: "owned";
      owner: TurnOwner;
      turnLease: TurnLeaseIdentity;
    };

let turnOwnership: TurnOwnership =
  TURN_ID !== null && TURN_LEASE_GENERATION !== null
    ? {
        status: "owned",
        owner: "provider",
        turnLease: { turnId: TURN_ID, leaseGeneration: TURN_LEASE_GENERATION },
      }
    : { status: "idle" };
let terminalReason: LeaseTerminalReason | null = null;

export function getTurnOwnership(): TurnOwnership {
  return turnOwnership;
}

export function beginTurnOwnership(
  owner: TurnOwner,
  turnLease: TurnLeaseIdentity,
): void {
  turnOwnership = { status: "owned", owner, turnLease };
  terminalReason = null;
}

export function endTurnOwnership(): void {
  turnOwnership = { status: "idle" };
  terminalReason = null;
}

export function releaseTurnLeaseForCompletion(): void {
  endTurnOwnership();
}

export function getCurrentTurnLease(): TurnLeaseIdentity | null {
  return turnOwnership.status === "owned" ? turnOwnership.turnLease : null;
}

export function canSendTurnHeartbeat(ownership: TurnOwnership): boolean {
  return ownership.status === "owned";
}

export function appendCurrentTurnLease(args: JsonObject): void {
  const identity = getCurrentTurnLease();
  if (identity === null) return;
  args.turnId = identity.turnId;
  args.leaseGeneration = identity.leaseGeneration;
}

export function getLeaseTerminalReason(): LeaseTerminalReason | null {
  return terminalReason;
}

function isSameTurnLease(
  a: TurnLeaseIdentity,
  b: TurnLeaseIdentity | null,
): boolean {
  if (b === null) return false;
  return a.turnId === b.turnId && a.leaseGeneration === b.leaseGeneration;
}

export type TurnLeaseExitDecision =
  | { action: "continue" }
  | { action: "wait" }
  | { action: "exit"; reason: LeaseTerminalReason };

export function decideTurnLeaseExit(input: {
  terminalReason: LeaseTerminalReason | null;
  exitScheduled: boolean;
}): TurnLeaseExitDecision {
  if (input.terminalReason === null) return { action: "continue" };
  if (input.exitScheduled) return { action: "wait" };
  return { action: "exit", reason: input.terminalReason };
}

function parseTerminalReason(value: JsonValue): LeaseTerminalReason | null {
  if (
    value === "unknown_turn" ||
    value === "closed" ||
    value === "superseded" ||
    value === "timeout" ||
    value === "cancelled"
  ) {
    return value;
  }
  return null;
}

export function noteHeartbeatResponse(
  response: string | JsonValue,
  sentUnder: TurnLeaseIdentity,
): boolean {
  if (terminalReason !== null) return true;
  let parsed: JsonValue;
  if (typeof response === "string") {
    try {
      parsed = JSON.parse(response);
    } catch {
      return false;
    }
  } else {
    parsed = response;
  }
  if (!isJsonObject(parsed)) {
    return false;
  }
  const responseValue = parsed.value;
  const payload =
    typeof responseValue === "object" &&
    responseValue !== null &&
    !Array.isArray(responseValue)
      ? responseValue
      : parsed;
  const lease = payload.lease;
  if (!isJsonObject(lease)) {
    return false;
  }
  if (lease.status !== "terminal") return false;
  const reason = parseTerminalReason(lease.reason) ?? "closed";
  const current = getCurrentTurnLease();
  if (!isSameTurnLease(sentUnder, current)) {
    log(
      "stale turn lease verdict ignored (" +
        reason +
        ") sentUnder=" +
        sentUnder.turnId +
        " current=" +
        String(current?.turnId),
    );
    return false;
  }
  terminalReason = reason;
  log("turn lease terminal (" + reason + ") turnId=" + String(current?.turnId));
  return true;
}
