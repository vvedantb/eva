import type { SandboxOwner } from "@eva/backend";

export function sandboxOwnerKey(owner: SandboxOwner): string {
  return `session-${owner.sessionId}`;
}

export const SANDBOX_STARTUP_PREFIX = {
  session: "session-startup-",
} as const satisfies Record<SandboxOwner["kind"], string>;

export function sandboxStartupEntityId(owner: SandboxOwner): string {
  return `${SANDBOX_STARTUP_PREFIX.session}${owner.sessionId}`;
}
