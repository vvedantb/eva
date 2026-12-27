"use node";

import { randomBytes } from "node:crypto";
import { v } from "convex/values";
import { hashComputerToken } from "@eva/shared/computerProtocol";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { authAction } from "./functions";
import { encryptValue } from "./encryption";
import { rejectSandboxCaller } from "./_auth/sandboxIdentity";
import { setupCommands } from "./_computers/setupScript";
import { computerServer } from "./_computers/server";
import { cloudflareAccess, deleteHost, deleteTunnel } from "./_computers/cloudflare";
import { cloudflareTunnelFields } from "./_validators/tableFields";
import { MAX_ADDRESSES, addressScopeArgs } from "./computerTunnels";

const FIRST_RETRY_MS = 60_000;
const MAX_TRIES = 6;

/** Adds a computer and returns the commands that link it. Shown once. */
export const link = authAction({
  args: {},
  returns: v.object({
    computerId: v.id("computers"),
    commands: v.object({ windows: v.string(), unix: v.string() }),
  }),
  handler: async (
    ctx,
  ): Promise<{
    computerId: Id<"computers">;
    commands: { windows: string; unix: string };
  }> => {
    await rejectSandboxCaller(ctx);
    const token = randomBytes(32).toString("hex");
    const computerId = await ctx.runMutation(internal.computers.insertLinked, {
      userId: ctx.userId,
      tokenHash: await hashComputerToken(token),
      sealedToken: await encryptValue(token),
    });
    const { siteUrl } = computerServer();
    return { computerId, commands: setupCommands({ siteUrl, token }) };
  },
});

/**
 * Deletes at Cloudflare what a deleted chat, or with `tunnel` a removed
 * computer, leaves there. Safe to run again: it forgets an address only after
 * Cloudflare did.
 */
export const closeTunnel = internalAction({
  args: {
    ...addressScopeArgs,
    tunnel: v.optional(v.object(cloudflareTunnelFields)),
    tries: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, { tries = 1, ...what }): Promise<null> => {
    const { tunnel, ...scope } = what;
    const open = await ctx.runQuery(internal.computerTunnels.addresses, scope);
    if (open.length === 0 && !tunnel) return null;
    try {
      const access = cloudflareAccess();
      if (!access) throw new Error("CLOUDFLARE_API_TOKEN or COMPUTER_PREVIEW_DOMAIN is not set");
      await Promise.all(
        open.map(async ({ id, zoneId, recordId }) => {
          await deleteHost(access, zoneId, recordId);
          await ctx.runMutation(internal.computerTunnels.forgetAddress, { id });
        }),
      );
      if (open.length === MAX_ADDRESSES) {
        await ctx.scheduler.runAfter(0, internal.computersNode.closeTunnel, what);
      } else if (tunnel) {
        await deleteTunnel(access, tunnel);
      }
    } catch (error) {
      console.error(`[computers] try ${tries} to delete addresses of ${scope.computerId} failed`, error);
      if (tries < MAX_TRIES) {
        await ctx.scheduler.runAfter(
          FIRST_RETRY_MS * 2 ** (tries - 1),
          internal.computersNode.closeTunnel,
          { ...what, tries: tries + 1 },
        );
      }
    }
    return null;
  },
});
