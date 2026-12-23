import type { Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { sessionStatusValidator } from "../_validators/enums";

export type SandboxStatus = Infer<typeof sessionStatusValidator> | undefined;

export function canRequestSandboxStart(status: SandboxStatus): boolean {
  return status !== "stopping";
}

export function shouldApplySandboxStartFailure(status: SandboxStatus): boolean {
  return status === "starting";
}

export function nextSandboxStartAttempt(current: number | undefined): number {
  return (current ?? 0) + 1;
}

export function isCurrentSandboxStartAttempt(
  current: number | undefined,
  attempt: number | undefined,
): boolean {
  return attempt === undefined || attempt === current;
}

export function isSupersededStart(
  current: number | undefined,
  attempt: number | undefined,
): boolean {
  return !isCurrentSandboxStartAttempt(current, attempt);
}

/** True while the stop asked for on `startAttempt` still applies: the session is stopping and nobody restarted it. */
export function ownsSandboxStop(
  session: { status: SandboxStatus; sandboxStartAttempt?: number },
  startAttempt: number | undefined,
): boolean {
  return (
    session.status === "stopping" &&
    isCurrentSandboxStartAttempt(session.sandboxStartAttempt ?? 0, startAttempt)
  );
}

export async function discardUntrackedSandbox(
  ctx: MutationCtx,
  args: {
    sandboxId: string;
    trackedSandboxId: string | undefined;
    repoId: Id<"githubRepos"> | undefined;
    isNew: boolean;
  },
): Promise<void> {
  if (args.repoId === undefined || args.sandboxId === args.trackedSandboxId) {
    return;
  }
  const action = args.isNew
    ? internal.sandbox.deleteSandbox
    : internal.sandbox.stopSandbox;
  console.log(
    `[sandbox] ${args.isNew ? "deleting" : "stopping"} untracked sandbox ${args.sandboxId} (tracked ${args.trackedSandboxId ?? "none"})`,
  );
  await ctx.scheduler.runAfter(0, action, {
    sandboxId: args.sandboxId,
    repoId: args.repoId,
  });
}

export const STUCK_STARTING_EXPIRE_MS = 20 * 60_000;

const STUCK_STARTING_ERROR = "Sandbox start timed out. Press Start to retry.";

export async function scheduleStuckStartExpiry(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  startAttempt: number,
): Promise<void> {
  await ctx.scheduler.runAfter(
    STUCK_STARTING_EXPIRE_MS,
    internal.sessions.sandboxError,
    { sessionId, error: STUCK_STARTING_ERROR, startAttempt },
  );
}
