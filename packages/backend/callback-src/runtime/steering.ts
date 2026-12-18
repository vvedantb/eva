import { unwrapConvexMutationPayload } from "../http/convexClient.js";
import { pushSteerStep } from "../parse/canonical.js";
import type { JsonValue } from "../types.js";
import { isJsonObject } from "../utils.js";

export type SteerHandoff = { id: string; text: string; prompt: string };
type SteerAck = { id: string; delivered: boolean };

const pendingAcks: SteerAck[] = [];

export function readSteers(result: JsonValue): SteerHandoff[] {
  const payload = unwrapConvexMutationPayload(result);
  const field = payload?.steers;
  if (!Array.isArray(field)) return [];
  const steers: SteerHandoff[] = [];
  for (const item of field) {
    if (!isJsonObject(item)) {
      continue;
    }
    const { id, text, prompt } = item;
    if (typeof id === "string" && typeof text === "string") {
      steers.push({ id, text, prompt: typeof prompt === "string" ? prompt : text });
    }
  }
  return steers;
}

export function steerClaimArgs(acceptSteer: boolean): {
  acceptSteer: boolean;
  steerAcks?: SteerAck[];
} {
  return pendingAcks.length > 0
    ? { acceptSteer, steerAcks: [...pendingAcks] }
    : { acceptSteer };
}

export function confirmSteerAcks(
  sent: ReturnType<typeof steerClaimArgs>,
): void {
  pendingAcks.splice(0, sent.steerAcks?.length ?? 0);
}

export async function deliverSteers(
  steers: SteerHandoff[],
  inject: (text: string) => Promise<boolean>,
): Promise<void> {
  for (const steer of steers) {
    const delivered = await inject(steer.prompt).catch(() => false);
    if (delivered) pushSteerStep(steer.text);
    pendingAcks.push({ id: steer.id, delivered });
  }
}
