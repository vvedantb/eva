import type { ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { sandboxOwnerValidator, type SandboxOwner } from "../_sandbox/owner";
import { isSandboxClosingStatus } from "../_sandbox/closingStatus";

/** A PTY belongs to a session's sandbox. */
export const ownerArg = sandboxOwnerValidator;

export interface ResolvedOwner {
  sandboxId: string;
  repoId: Id<"githubRepos">;
  isStoppingOrClosed: boolean;
}

export async function resolveOwner(
  ctx: ActionCtx,
  owner: SandboxOwner,
): Promise<ResolvedOwner> {
  const session = await ctx.runQuery(internal.sessions.getInternal, {
    id: owner.sessionId,
  });
  if (!session) throw new Error("Session not found");
  if (!session.sandboxId) throw new Error("Sandbox not active");
  return {
    sandboxId: session.sandboxId,
    repoId: session.repoId,
    isStoppingOrClosed: isSandboxClosingStatus(session.status),
  };
}
