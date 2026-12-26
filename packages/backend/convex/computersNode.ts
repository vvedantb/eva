"use node";

import { randomBytes } from "node:crypto";
import { v } from "convex/values";
import { hashComputerToken } from "@eva/shared/computerProtocol";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { authAction } from "./functions";
import { encryptValue } from "./encryption";
import { rejectSandboxCaller } from "./_auth/sandboxIdentity";
import { setupCommands } from "./_computers/setupScript";
import { computerServer } from "./_computers/server";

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
