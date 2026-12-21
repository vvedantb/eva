import { BaseConvexClient } from "convex/browser";
import { CONVEX_URL } from "../config.js";
import { currentVmToken } from "../http/convexClient.js";
import { log } from "../utils.js";
import {
  DAEMON_CLAIM_POLL_TIMING,
  entityMutationArgs,
} from "./daemonProcess.js";

const HAS_PENDING_CLAIM = "sessionWorkflow:hasPendingClaim";
const REAUTHENTICATE_AFTER_MS = 30_000;

/** What the backend last said about this chat. Only `quiet` lets a daemon skip a claim. */
export type ClaimSignal = "unknown" | "quiet" | "pending";

/**
 * Decides which claim polls reach the backend. A live subscription says when the
 * chat has work, so a quiet daemon sends only a rare safety claim. Without a
 * live answer every poll goes out. `sleep` ends early when work arrives.
 */
export class ClaimGate {
  private signal: ClaimSignal = "unknown";
  private lastClaimAtMs = 0;
  private wakePending = false;
  private wakeSleeper: (() => void) | null = null;

  constructor(private readonly isConnected: () => boolean) {}

  receive(signal: ClaimSignal): void {
    this.signal = signal;
    if (signal !== "pending") return;
    if (this.wakeSleeper) this.wakeSleeper();
    else this.wakePending = true;
  }

  takeClaimSlot(params: {
    busy: boolean;
    hasSteerAcks: boolean;
    now?: number;
  }): boolean {
    const now = params.now ?? Date.now();
    const safetyMs = params.busy
      ? DAEMON_CLAIM_POLL_TIMING.quietBusyClaimMs
      : DAEMON_CLAIM_POLL_TIMING.quietIdleClaimMs;
    const skip =
      this.signal === "quiet" &&
      !params.hasSteerAcks &&
      now - this.lastClaimAtMs < safetyMs &&
      this.isConnected();
    if (skip) return false;
    this.lastClaimAtMs = now;
    return true;
  }

  sleep(ms: number): Promise<void> {
    if (this.wakePending) {
      this.wakePending = false;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const wake = () => {
        clearTimeout(timer);
        this.wakeSleeper = null;
        resolve();
      };
      const timer = setTimeout(wake, ms);
      this.wakeSleeper = wake;
    });
  }
}

/** Subscribes to the chat this daemon serves. */
export function openClaimGate(): ClaimGate {
  if (!CONVEX_URL || typeof WebSocket === "undefined") {
    return new ClaimGate(() => false);
  }
  const target = entityMutationArgs({});
  const client = new BaseConvexClient(
    CONVEX_URL,
    () => gate.receive(readClaimSignal(client, target)),
    {
      skipConvexDeploymentUrlCheck: true,
      unsavedChangesWarning: false,
      logger: false,
    },
  );
  const gate = new ClaimGate(
    () => client.connectionState().isWebSocketConnected,
  );
  const authenticate = () => {
    client.setAuth(
      () => currentVmToken().catch(() => null),
      (authenticated) => {
        if (!authenticated) setTimeout(authenticate, REAUTHENTICATE_AFTER_MS);
      },
    );
  };
  authenticate();
  client.subscribe(HAS_PENDING_CLAIM, target);
  return gate;
}

function readClaimSignal(
  client: BaseConvexClient,
  target: ReturnType<typeof entityMutationArgs>,
): ClaimSignal {
  try {
    const pending = client.localQueryResult(HAS_PENDING_CLAIM, target);
    if (pending === undefined) return "unknown";
    return pending === false ? "quiet" : "pending";
  } catch (error) {
    log("claim signal failed, polling instead: " + String(error));
    return "unknown";
  }
}
