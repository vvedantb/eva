"use node";

import { v } from "convex/values";
import { action } from "./_generated/server";
import { resolveSandboxCredentials } from "./envVarResolver";
import { getSandboxHandle } from "./_sandbox_runtime/helpers";
import { ownerArg, resolveOwner } from "./_pty/owners";
import { assertActionSandboxAccess } from "./functions";
import { internal } from "./_generated/api";
import { ensureSharedTerminal } from "./_pty/sharedTerminal";

export const connectPty = action({
  args: {
    owner: ownerArg,
    cols: v.number(),
    rows: v.number(),
    ptyInstanceId: v.optional(v.string()),
    isRetry: v.optional(v.boolean()),
  },
  returns: v.object({
    wsUrl: v.string(),
    ptySessionId: v.string(),
    isNewPty: v.boolean(),
    ptyProtocol: v.literal("vercel"),
    ptyAuthToken: v.optional(v.string()),
    sharedPtySessionName: v.optional(v.string()),
    initialOutput: v.optional(v.string()),
  }),
  handler: async (
    ctx,
    args,
  ): Promise<{
    wsUrl: string;
    ptySessionId: string;
    isNewPty: boolean;
    ptyProtocol: "vercel";
    ptyAuthToken?: string;
    sharedPtySessionName?: string;
    initialOutput?: string;
  }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const resolved = await resolveOwner(ctx, args.owner);
    await assertActionSandboxAccess(ctx, resolved.repoId, resolved.sandboxId);
    if (resolved.isStoppingOrClosed) {
      throw new Error("Sandbox is not running. Start the sandbox first.");
    }
    if (!args.isRetry) {
      await ctx.runMutation(internal._sandbox.activity.touchBySandbox, {
        sandboxId: resolved.sandboxId,
        source: "terminal",
        clerkUserId: identity.subject,
      });
    }
    await resolveSandboxCredentials(ctx, resolved.repoId);

    const handle = await getSandboxHandle(
      ctx,
      resolved.repoId,
      resolved.sandboxId,
    );
    const shared = await ensureSharedTerminal(handle, args.ptyInstanceId);
    const terminal = await handle.openTerminal();
    return {
      wsUrl: terminal.wsUrl,
      ptySessionId: shared.sessionName,
      isNewPty: shared.isNewPty,
      ptyProtocol: terminal.protocol,
      initialOutput: shared.initialOutput,
      ptyAuthToken: terminal.authToken,
      sharedPtySessionName: shared.sessionName,
    };
  },
});

export const resizePty = action({
  args: {
    owner: ownerArg,
    cols: v.number(),
    rows: v.number(),
    ptyInstanceId: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const resolved = await resolveOwner(ctx, args.owner);
    await assertActionSandboxAccess(ctx, resolved.repoId, resolved.sandboxId);
    return null;
  },
});

export const disconnectPty = action({
  args: {
    owner: ownerArg,
    ptyInstanceId: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const resolved = await resolveOwner(ctx, args.owner);
    await assertActionSandboxAccess(ctx, resolved.repoId, resolved.sandboxId);
    return null;
  },
});
