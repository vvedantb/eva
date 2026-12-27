"use node";

import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { ConvexComputerTransport } from "./_computers/transport";
import { ComputerSandboxClient } from "./_sandbox/computerProvider";
import { resolveSandboxContext } from "./_sandbox_runtime/helpers";
import { createSandboxAndPrepareRepo, SESSION_LIFECYCLE } from "./_sandbox_runtime/git";
import { deleteSandboxAndCredentials } from "./_sandbox_runtime/gitCredentials";
import { isSandboxGoneError } from "./_sandbox_runtime/sandboxErrors";
import { sessionSandboxProfile } from "./_sessions/owner";
import { computerSnapshotFields } from "./_validators/tableFields";

/** Makes the container that the snapshot is taken of: a fresh clone, like a chat's. */
export const createContainer = internalAction({
  args: { id: v.id("computerSnapshots") },
  returns: v.string(),
  handler: async (ctx, { id }): Promise<string> => {
    const target = await ctx.runQuery(internal.computerSnapshots.buildTarget, { id });
    if (!target) throw new Error("the app or the computer was removed");
    const { computerId, repoId, owner, name, installationId } = target;
    const { client, sandboxEnvVars } = await resolveSandboxContext(ctx, repoId);
    const { sandbox } = await createSandboxAndPrepareRepo(
      ctx,
      client,
      installationId,
      owner,
      name,
      sandboxEnvVars,
      SESSION_LIFECYCLE,
      undefined,
      undefined,
      undefined,
      { mode: "all" },
      undefined,
      true,
      undefined,
      undefined,
      false,
      { ...sessionSandboxProfile(undefined), computerId },
    );
    const claimed = await ctx.runMutation(internal.computerSnapshots.claimContainer, {
      id,
      ref: sandbox.id,
    });
    if (!claimed) {
      await deleteSandboxAndCredentials(ctx, sandbox);
      throw new Error("the preparation ended before its container was ready");
    }
    return sandbox.id;
  },
});

export const removeLeftovers = internalAction({
  args: { id: v.id("computerSnapshots"), leftovers: computerSnapshotFields.leftovers },
  returns: v.null(),
  handler: async (ctx, { id, leftovers }): Promise<null> => {
    const client = new ComputerSandboxClient(new ConvexComputerTransport(ctx));
    for (const { kind, ref } of leftovers) {
      if (kind === "snapshot") await client.deleteSnapshot(ref);
      else await removeContainer(client, ref);
      if (kind === "container") {
        await ctx.runMutation(internal.sandboxGitCredentials.deleteBySandboxId, { sandboxId: ref });
      }
      await ctx.runMutation(internal.computerSnapshots.removedLeftover, { id, ref });
    }
    return null;
  },
});

async function removeContainer(client: ComputerSandboxClient, ref: string): Promise<void> {
  try {
    const container = await client.get(ref);
    await container.delete();
  } catch (error) {
    if (!isSandboxGoneError(error)) throw error;
  }
}
