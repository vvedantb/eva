import { unwrapConvexMutationPayload } from "../http/convexClient.js";
import type { JsonValue } from "../types.js";
import type { TurnLeaseIdentity } from "../runtime/turnLease.js";

export function readStopTaskToolUseIds(result: JsonValue): string[] {
  const payload = unwrapConvexMutationPayload(result);
  if (!payload) {
    return [];
  }
  const field = payload.stopTaskToolUseIds;
  if (!Array.isArray(field)) {
    return [];
  }
  return field.filter((id): id is string => typeof id === "string");
}

export function readCancelRequested(result: JsonValue): boolean {
  const payload = unwrapConvexMutationPayload(result);
  if (!payload) return false;
  return payload.cancelRequested === true;
}

export function readUsageRefreshRequested(result: JsonValue): boolean {
  const payload = unwrapConvexMutationPayload(result);
  if (!payload) return false;
  return payload.usageRefreshRequested === true;
}

export function readTurnLeaseIdentity(
  result: JsonValue,
): TurnLeaseIdentity | null {
  const payload = unwrapConvexMutationPayload(result);
  if (!payload) return null;
  const turnId = payload.turnId;
  const leaseGeneration = payload.leaseGeneration;
  if (
    typeof turnId !== "string" ||
    typeof leaseGeneration !== "number" ||
    !Number.isSafeInteger(leaseGeneration) ||
    leaseGeneration <= 0
  ) {
    return null;
  }
  return { turnId, leaseGeneration };
}
