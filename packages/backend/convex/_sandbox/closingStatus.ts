/**
 * Named reads of a session's sandbox `status` (the machine lives in
 * `./transitions`). A leaf module: no imports, so any file can use it.
 */

/** Statuses that must not be exec'd — Vercel resume would wake a stopped VM. */
export function isSandboxClosingStatus(
  status: string | undefined,
): boolean {
  return status === "closed" || status === "stopping";
}

/** A start or stop is in flight: wait for it, do not start another. */
export function isSandboxTransitioningStatus(
  status: string | undefined,
): boolean {
  return status === "starting" || status === "stopping";
}

/** The sandbox is up or on its way up. */
export function isSandboxRunningOrStartingStatus(
  status: string | undefined,
): boolean {
  return status === "active" || status === "starting";
}
