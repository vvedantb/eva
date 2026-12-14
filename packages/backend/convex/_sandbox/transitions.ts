import type { Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { sessionStatusValidator } from "../_validators/enums";
import { markAllRunningExited } from "../backgroundProcesses";
import { isSessionArchived } from "../_sessions/archive";

/**
 * A session's sandbox lifecycle (`status`):
 *
 *   closed ──start──▶ starting ──ready──▶ active ──stop──▶ stopping ──settled──▶ closed
 *                        └──────failure──────▶ closed       └─stop failed─▶ active
 *   active ──VM gone──▶ closed          closed ──turn validated its VM──▶ active
 *   any ──stop with no VM / project branch moved──▶ closed
 *
 * `undefined` behaves as `closed`. These guards are the only rules for
 * leaving a state; every writer of `status` asks here first, and every move
 * to `closed` goes through `markSessionSandboxClosed`.
 */
export type SandboxStatus = Infer<typeof sessionStatusValidator> | undefined;

/**
 * A user or queue wake may (re)start from anything except `stopping`. While a
 * stop is in flight its finalize still kills the VM, and `markSandboxClosed`
 * only settles a row that is still `stopping` — flipping to `starting` here
 * would skip the stop divider and the post-stop queue drain. The drain wakes
 * the sandbox again once the stop settles, so queued sends are not lost.
 *
 * `starting → starting` stays allowed: pressing Start again is the only way
 * out of a start whose action died.
 */
export function canRequestSandboxStart(status: SandboxStatus): boolean {
  return status !== "stopping";
}

/**
 * A start failure only owns the row while it is still `starting`. Otherwise a
 * newer attempt is `active`, or a stop already owns the outcome — closing
 * there would hide a live VM or post a false "Failed to start sandbox".
 */
export function shouldApplySandboxStartFailure(status: SandboxStatus): boolean {
  return status === "starting";
}

/** Why a session's sandbox closes. Each reason has its own source states. */
export type SandboxCloseReason =
  | "stop_settled"
  | "start_failed"
  | "vm_gone"
  | "no_vm"
  | "branch_moved";

export function canCloseSandbox(
  status: SandboxStatus,
  reason: SandboxCloseReason,
): boolean {
  switch (reason) {
    case "stop_settled":
      return status === "stopping";
    case "start_failed":
      return shouldApplySandboxStartFailure(status);
    case "vm_gone":
      return status === "active";
    case "no_vm":
    case "branch_moved":
      return true;
  }
}

type SandboxClosePatch = Partial<
  Pick<
    Doc<"sessions">,
    | "sandboxError"
    | "sandboxId"
    | "sandboxStartAttempt"
    | "branchName"
    | "sandboxBranch"
    | "sandboxGitSync"
  >
>;

/**
 * The one writer of `status: "closed"`. Every close has the same side effects:
 * the VM's processes are gone and the setup gate goes with the VM, so a later
 * resume never waits on a gate nothing will clear. `vm_gone` names the VM the
 * caller saw stop; a newer VM started since is left alone.
 */
export async function markSessionSandboxClosed(
  ctx: MutationCtx,
  session: Doc<"sessions">,
  close:
    | { reason: "vm_gone"; observedSandboxId: string | undefined }
    | {
        reason: Exclude<SandboxCloseReason, "vm_gone">;
        patch?: SandboxClosePatch;
      },
): Promise<boolean> {
  if (!canCloseSandbox(session.status, close.reason)) return false;
  if (
    close.reason === "vm_gone" &&
    session.sandboxId !== close.observedSandboxId
  ) {
    return false;
  }
  await markAllRunningExited(ctx.db, session._id);
  await ctx.db.patch(session._id, {
    ...(close.reason === "vm_gone" ? {} : close.patch),
    status: "closed",
    sandboxSetupPending: undefined,
    updatedAt: Date.now(),
  });
  return true;
}

/** Why a session's sandbox becomes `active`. */
export type SandboxActivateReason = "ready" | "turn_validated";

/**
 * `ready`: a start finished, unless a stop or failure already owns the row.
 * `turn_validated`: a turn found the tracked VM running behind a stale
 * `closed`; a stop in flight still wins. (A failed stop reverts `stopping`
 * to `active` inside `markSandboxClosed`, which owns `stopping`.)
 */
export function canActivateSandbox(
  status: SandboxStatus,
  reason: SandboxActivateReason,
): boolean {
  switch (reason) {
    case "ready":
      return status !== "stopping" && status !== "closed";
    case "turn_validated":
      return status === "closed";
  }
}

/**
 * What a turn workflow saw when it read the session. Undefined for workflows
 * journaled before turns carried it; those keep only the archive check.
 */
export type TurnSandboxObservation = {
  sandboxId?: string;
  startAttempt?: number;
};

/**
 * A turn workflow starts its own VM when the tracked one is not healthy. Its
 * writes apply only while the session still tracks the VM the turn saw (or
 * the turn's own), no newer Start took over, no stop is in flight, and the
 * session is not done.
 */
export function isTurnSandboxCurrent(
  session: Doc<"sessions">,
  turnSandboxId: string,
  observed: TurnSandboxObservation | undefined,
): boolean {
  if (isSessionArchived(session) || session.status === "stopping") {
    return false;
  }
  if (!observed) return true;
  return (
    (session.sandboxId === observed.sandboxId ||
      session.sandboxId === turnSandboxId) &&
    isCurrentSandboxStartAttempt(
      session.sandboxStartAttempt,
      observed.startAttempt,
    )
  );
}

/**
 * Each request that moves a sandbox to `starting` bumps
 * `sandboxStartAttempt` and hands the new number to its start action. The
 * action's ready / failure writes carry it back, so a slower, older attempt
 * cannot close or re-point a sandbox that a newer attempt now owns.
 */
export function nextSandboxStartAttempt(current: number | undefined): number {
  return (current ?? 0) + 1;
}

/**
 * `attempt` is undefined for starts that carry no token: the first boot of a
 * new session, internal starts such as the project interview, and jobs
 * scheduled before the token existed. Those keep the status-only rules above.
 */
export function isCurrentSandboxStartAttempt(
  current: number | undefined,
  attempt: number | undefined,
): boolean {
  return attempt === undefined || attempt === current;
}

/**
 * True once a newer start request owns the sandbox. This start's writes are
 * already ignored (see above), but its remaining steps would still run against
 * the live VM — relaunching the dev server under the newer start dropped every
 * attached terminal. Untokened starts never are.
 */
export function isSupersededStart(
  current: number | undefined,
  attempt: number | undefined,
): boolean {
  return !isCurrentSandboxStartAttempt(current, attempt);
}

/**
 * A ready / allocated write that is ignored — a stale attempt, or a start that
 * finished after Stop or archive — would leave a VM nothing tracks. Delete it
 * unless the row tracks that same VM: a resume of the tracked VM is left to
 * the stop / archive path that already owns it. A fresh VM never ran user
 * work, so deleting it loses nothing.
 */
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

/**
 * A start whose action died (Convex does not retry actions) stays `starting`
 * with nothing left to settle it. Past this, the attempt's own failure path
 * closes it so Start works again; normal starts finish well inside it.
 */
export const STUCK_STARTING_EXPIRE_MS = 20 * 60_000;

const STUCK_STARTING_ERROR = "Sandbox start timed out. Press Start to retry.";

/**
 * Schedules the attempt's failure write. It is fenced like any other: a no-op
 * once the attempt went `active`, was stopped, or a newer attempt took over.
 */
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
