import { unwrapConvexMutationPayload } from "../http/convexClient.js";
import type { JsonObject, JsonValue } from "../types.js";
import {
  beginTurnOwnership,
  endTurnOwnership,
  getCurrentTurnLease,
  getTurnOwnership,
  type TurnLeaseIdentity,
} from "../runtime/turnLease.js";
import { log } from "../utils.js";
import { readTurnLeaseIdentity } from "./claimPendingTurnParse.js";
import {
  beginTurnCheckpoint,
  resetTurnCheckpoint,
} from "../runtime/turnCheckpoint.js";

type ClaimedInteractionMode = "default" | "plan";

export type ClaimedTurn = {
  prompt: string;
  attachmentUrls: string[];
  interactionMode: ClaimedInteractionMode;
  turnLease: TurnLeaseIdentity;
};

export function readClaimedTurn(result: JsonValue): ClaimedTurn | null {
  const payload = unwrapConvexMutationPayload(result);
  if (!payload || typeof payload.prompt !== "string") return null;
  const lifecycle = payload.turnLifecycle;
  if (lifecycle !== "durable") return null;
  const attachmentUrls = Array.isArray(payload.attachmentUrls)
    ? payload.attachmentUrls.filter(
        (url): url is string => typeof url === "string",
      )
    : [];
  const interactionMode: ClaimedInteractionMode = "default";
  const turnLease = readTurnLeaseIdentity(result);
  if (turnLease === null) {
    throw new Error("Durable claimed turn did not include a lease identity");
  }
  return { prompt: payload.prompt, attachmentUrls, interactionMode, turnLease };
}

export function startClaimedTurn(turn: ClaimedTurn): void {
  if (claimedTurnLifecycleStatus() === "active") {
    throw new Error(
      "Cannot start a claimed turn while another claim is active",
    );
  }
  beginTurnOwnership("claim", turn.turnLease);
  beginTurnCheckpoint();
}

export function appendClaimedTurnCompletion(args: JsonObject): void {
  const ownership = getTurnOwnership();
  if (ownership.status !== "owned" || ownership.owner !== "claim") {
    throw new Error("Cannot complete a claimed turn before it starts");
  }
  args.turnId = ownership.turnLease.turnId;
  args.leaseGeneration = ownership.turnLease.leaseGeneration;
}

export function finishClaimedTurn(): void {
  endTurnOwnership();
  resetTurnCheckpoint();
}

export function claimedTurnLifecycleStatus(): "idle" | "active" {
  const ownership = getTurnOwnership();
  return ownership.status === "owned" && ownership.owner === "claim"
    ? "active"
    : "idle";
}

function shouldParkClaimedTurn(input: {
  hasActiveRealTurn: boolean;
  isCancellationInFlight: boolean;
  currentLeaseTurnId: string | null;
  claimedLeaseTurnId: string | null;
}): boolean {
  if (!input.hasActiveRealTurn || input.isCancellationInFlight) return true;
  return (
    input.claimedLeaseTurnId !== null &&
    input.claimedLeaseTurnId !== input.currentLeaseTurnId
  );
}

export function routeClaimedTurn(input: {
  turn: ClaimedTurn;
  hasActiveRealTurn: boolean;
  isCancellationInFlight: boolean;
  park: () => boolean;
  logPrefix: string;
}): "parked" | "duplicate" | "discarded" {
  const shouldPark = shouldParkClaimedTurn({
    hasActiveRealTurn: input.hasActiveRealTurn,
    isCancellationInFlight: input.isCancellationInFlight,
    currentLeaseTurnId: getCurrentTurnLease()?.turnId ?? null,
    claimedLeaseTurnId: input.turn.turnLease.turnId,
  });
  if (!shouldPark) {
    log(
      `${input.logPrefix}: claim discarded while real turn active (prompt lost; pendingTurn was already cleared)`,
    );
    return "discarded";
  }
  if (input.park()) return "parked";
  log(`${input.logPrefix}: duplicate claimed turn ignored`);
  return "duplicate";
}
