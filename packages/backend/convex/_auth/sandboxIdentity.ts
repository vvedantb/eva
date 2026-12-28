import type { Auth, UserIdentity } from "convex/server";
import { SANDBOX_JWT_ISSUER } from "../sandboxAuthConfig";

export const EVA_MCP_CLAIM = "evaMcp";

export const EVA_READ_ONLY_GIT_CLAIM = "evaReadOnlyGit";

export function isReadOnlyGitIdentity(identity: UserIdentity | null): boolean {
  return (
    identity !== null &&
    isSandboxIdentity(identity) &&
    identity[EVA_READ_ONLY_GIT_CLAIM] === true
  );
}

export function isSandboxIdentity(
  identity: Pick<UserIdentity, "issuer"> | null,
): boolean {
  return identity?.issuer === SANDBOX_JWT_ISSUER;
}

export function isSandboxVmIdentity(identity: UserIdentity | null): boolean {
  return (
    identity !== null &&
    isSandboxIdentity(identity) &&
    identity[EVA_MCP_CLAIM] !== true
  );
}

/** Whether a person called this in the app: not an agent with a token, and not Eva itself. */
export async function isPersonCalling(ctx: { auth: Auth }): Promise<boolean> {
  const identity = await ctx.auth.getUserIdentity();
  return identity !== null && !isSandboxIdentity(identity);
}

export async function rejectSandboxCaller(ctx: { auth: Auth }): Promise<void> {
  if (isSandboxVmIdentity(await ctx.auth.getUserIdentity())) {
    throw new Error("Not available from a sandbox");
  }
}
