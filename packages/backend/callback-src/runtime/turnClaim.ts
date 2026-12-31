import { randomUUID } from "crypto";
import { CLAIM_MUTATION } from "../config.js";
import { callConvexWithRetry } from "../http/convexClient.js";
import type { JsonValue } from "../types.js";
import { entityMutationArgs } from "./daemonProcess.js";

let claimId: string | undefined;

export function hasUnconfirmedClaim(): boolean {
  return claimId !== undefined;
}

/**
 * Asks the backend for this chat's next turn. The claim keeps its id until a
 * reply arrives, so the backend can repeat a reply that was lost on the way.
 */
export async function requestTurnClaim(
  fields: Record<string, JsonValue>,
): Promise<JsonValue> {
  claimId ??= randomUUID();
  const reply = await callConvexWithRetry(
    "mutation",
    CLAIM_MUTATION ?? "",
    entityMutationArgs({ ...fields, claimId }),
  );
  claimId = undefined;
  return reply;
}
