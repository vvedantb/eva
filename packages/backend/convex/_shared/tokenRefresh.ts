import type { ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { sleep } from "./async";

const REFRESH_LEASE_MS = 45_000;
const REFRESH_WAIT_MS = 20_000;
const REFRESH_POLL_MS = 300;

export type StoredLogin<T> =
  | { kind: "settled"; value: T }
  | { kind: "expired"; refresh: () => Promise<T> };

/**
 * Refreshes a stored login once however many callers need it, because a
 * refresh token works only once. One caller holds the lease and refreshes; the
 * rest wait and read what it saved. `read` runs again under the lease, so a
 * login another caller just saved is never refreshed a second time.
 */
export async function refreshOnce<T>(
  ctx: Pick<ActionCtx, "runMutation">,
  loginKey: string,
  read: () => Promise<StoredLogin<T>>,
): Promise<T> {
  const entityId = `token-refresh:${loginKey}`;
  const deadline = Date.now() + REFRESH_WAIT_MS;
  while (Date.now() < deadline) {
    const stored = await read();
    if (stored.kind === "settled") return stored.value;
    const leaseId = await ctx.runMutation(
      internal.sandboxDaemon.claimDaemonLaunchLease,
      { entityId, ttlMs: REFRESH_LEASE_MS },
    );
    if (leaseId === null) {
      await sleep(REFRESH_POLL_MS);
      continue;
    }
    try {
      const current = await read();
      return current.kind === "settled"
        ? current.value
        : await current.refresh();
    } finally {
      await ctx.runMutation(internal.sandboxDaemon.releaseDaemonLaunchLease, {
        leaseId,
      });
    }
  }
  throw new Error("Timed out waiting for a login renewal. Try again.");
}
