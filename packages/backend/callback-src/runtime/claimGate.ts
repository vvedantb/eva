import { BaseConvexClient } from "convex/browser";
import { CONVEX_URL } from "../config.js";
import { currentVmToken } from "../http/convexClient.js";
import { log } from "../utils.js";
import { entityMutationArgs } from "./daemonProcess.js";
import { hasUnconfirmedClaim } from "./turnClaim.js";

const HAS_PENDING_CLAIM = "sessionWorkflow:hasPendingClaim";
const RECOVERY_CHECK_MS = 30_000;
const REFRESH_LEEWAY_SECONDS = 4 * 60;

/** What the backend last said about this chat. Only `quiet` lets a daemon skip a claim. */
export type ClaimSignal = "unknown" | "quiet" | "pending";

type WakeState = { kind: "idle" } | { kind: "notified" } | { kind: "sleeping"; wake: () => void };

/** Only a live, quiet subscription can suppress a claim. A lost reply still needs its receipt. */
export class ClaimGate {
  private signal: ClaimSignal = "unknown";
  private wakeState: WakeState = { kind: "idle" };

  constructor(private readonly isConnected: () => boolean) {}

  receive(signal: ClaimSignal): void {
    this.signal = signal;
    if (signal !== "pending") return;
    if (this.wakeState.kind === "sleeping") this.wakeState.wake();
    else this.wakeState = { kind: "notified" };
  }

  shouldClaim(hasSteerAcks = false): boolean {
    return this.signal !== "quiet" || hasSteerAcks || hasUnconfirmedClaim() || !this.isConnected();
  }

  sleep(ms: number): Promise<void> {
    if (this.wakeState.kind === "notified") {
      this.wakeState = { kind: "idle" };
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const wake = () => {
        clearTimeout(timer);
        this.wakeState = { kind: "idle" };
        resolve();
      };
      const timer = setTimeout(wake, ms);
      this.wakeState = { kind: "sleeping", wake };
    });
  }
}

/**
 * Subscribes to the chat this daemon serves.
 *
 * The leeway renews a 15-minute token at minute 11, before HTTP callers do at
 * minute 12, so one renewal serves both.
 *
 * Convex asks for a new token only when an AuthError reaches it. The server
 * closes the connection right behind that message, so it is often lost, and the
 * client then reconnects with the same expired token for ever. Each reconnect
 * looks connected for a moment, so the recovery check also reads the token's
 * expiry. It replaces such a client; calling `setAuth` again could strand one
 * that is already signing in.
 */
export function openClaimGate(): ClaimGate {
  const url = CONVEX_URL;
  if (!url || typeof WebSocket === "undefined") {
    return new ClaimGate(() => false);
  }
  const target = entityMutationArgs({});
  const connect = () => {
    const client = new BaseConvexClient(
      url,
      () => gate.receive(readClaimSignal(client, target)),
      {
        skipConvexDeploymentUrlCheck: true,
        unsavedChangesWarning: false,
        logger: false,
        authRefreshTokenLeewaySeconds: REFRESH_LEEWAY_SECONDS,
      },
    );
    client.setAuth(
      ({ forceRefreshToken }) => currentVmToken(forceRefreshToken),
      () => {},
    );
    client.subscribe(HAS_PENDING_CLAIM, target);
    return client;
  };
  const isLive = () =>
    client.connectionState().isWebSocketConnected &&
    Number(client.getCurrentAuthClaims()?.decoded.exp) * 1000 > Date.now();
  const gate = new ClaimGate(isLive);
  let client = connect();
  setInterval(async () => {
    if (isLive()) return;
    const token = await currentVmToken();
    if (token === client.getCurrentAuthClaims()?.token) return;
    void client.close();
    gate.receive("unknown");
    client = connect();
  }, RECOVERY_CHECK_MS);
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
