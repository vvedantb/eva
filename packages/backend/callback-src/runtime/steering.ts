import { CLAIM_MUTATION } from "../config.js";
import {
  callConvexWithRetry,
  unwrapConvexMutationPayload,
} from "../http/convexClient.js";
import { pushSteerStep } from "../parse/canonical.js";
import type { JsonValue } from "../types.js";
import { isJsonObject, log } from "../utils.js";
import { entityMutationArgs } from "./daemonProcess.js";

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
  const confirmed = new Set(sent.steerAcks);
  const waiting = pendingAcks.filter((ack) => !confirmed.has(ack));
  pendingAcks.splice(0, pendingAcks.length, ...waiting);
}

/**
 * Confirms taken steers before a turn reports its end: the end puts every
 * unconfirmed steer back in the queue, and the agent would then run it twice.
 */
export async function flushSteerAcks(): Promise<void> {
  const sent = steerClaimArgs(false);
  if (sent.steerAcks === undefined || !CLAIM_MUTATION) return;
  try {
    await callConvexWithRetry(
      "mutation",
      CLAIM_MUTATION,
      entityMutationArgs({ ...sent, acksOnly: true }),
    );
    confirmSteerAcks(sent);
  } catch (error) {
    log(
      "daemon: steer confirmation failed — " +
        (error instanceof Error ? error.message : String(error)),
    );
  }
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
