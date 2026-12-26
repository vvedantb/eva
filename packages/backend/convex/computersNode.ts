"use node";

import { randomBytes } from "node:crypto";
import { v } from "convex/values";
import { hashComputerToken } from "@eva/shared/computerProtocol";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { authAction } from "./functions";
import { encryptValue } from "./encryption";
import { rejectSandboxCaller } from "./_auth/sandboxIdentity";
import { buildInstallCommand } from "./_computers/installCommand";

/** Adds a computer and returns the command that links it. Shown once. */
export const link = authAction({
  args: { name: v.string() },
  returns: v.object({ computerId: v.id("computers"), command: v.string() }),
  handler: async (
    ctx,
    args,
  ): Promise<{ computerId: Id<"computers">; command: string }> => {
    await rejectSandboxCaller(ctx);
    const token = randomBytes(32).toString("hex");
    const computerId = await ctx.runMutation(internal.computers.insertLinked, {
      userId: ctx.userId,
      name: args.name.trim().slice(0, 60) || "Computer",
      tokenHash: await hashComputerToken(token),
      sealedToken: await encryptValue(token),
    });
    return { computerId, command: buildInstallCommand(token) };
  },
});
