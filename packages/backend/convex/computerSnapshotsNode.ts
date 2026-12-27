"use node";

import { v } from "convex/values";
import { errorMessage } from "@vvedantb/server";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { ConvexComputerTransport } from "./_computers/transport";
import { getComputerClient } from "./_sandbox/factory";
import type { SandboxClient } from "./_sandbox/provider";
import { resolveSandboxContext } from "./_sandbox_runtime/helpers";
import { createSandboxAndPrepareRepo, SESSION_LIFECYCLE } from "./_sandbox_runtime/git";
import { isSandboxGoneError } from "./_sandbox_runtime/sandboxErrors";
import { sessionSandboxProfile } from "./_sessions/owner";
import { computerLeftoverValidator } from "./_validators/tableFields";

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
      async ({ id: ref }) => {
        const running = await ctx.runMutation(internal.computerSnapshots.recordLeftover, {
          id,
          leftover: { kind: "container", ref },
        });
        if (!running) throw new Error("the preparation ended before its container was ready");
      },
      undefined,
      { mode: "all" },
      undefined,
      true,
      undefined,
      undefined,
      false,
      { ...sessionSandboxProfile(undefined), computerId },
    );
    return sandbox.id;
  },
});

/** What stays, because the computer went away, is tried again a minute later. */
export const removeLeftovers = internalAction({
  args: { id: v.id("computerSnapshots"), leftovers: v.array(computerLeftoverValidator) },
  returns: v.null(),
  handler: async (ctx, { id, leftovers }): Promise<null> => {
    const client = getComputerClient(new ConvexComputerTransport(ctx));
    for (const { kind, ref } of leftovers) {
      try {
        if (kind === "snapshot") {
          if (!(await client.deleteSnapshot(ref))) continue;
        } else {
          await removeContainer(client, ref);
          await ctx.runMutation(internal.sandboxGitCredentials.deleteBySandboxId, { sandboxId: ref });
        }
        await ctx.runMutation(internal.computerSnapshots.removedLeftover, { id, ref });
      } catch (error) {
        console.error(`[computers] ${ref} stays for now: ${errorMessage(error)}`);
      }
    }
    return null;
  },
});

async function removeContainer(client: SandboxClient, ref: string): Promise<void> {
  try {
    const container = await client.get(ref);
    await container.delete();
  } catch (error) {
    if (!isSandboxGoneError(error)) throw error;
  }
}
