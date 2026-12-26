"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { resolveSandboxCredentialsOnly } from "./envVarResolver";
import { getSandboxClient } from "./_sandbox/factory";
import { foreignSandboxDeployment } from "./_sandbox/tags";
import { errorMessage } from "@vvedantb/server";

const MIN_RUNNING_MS = 3 * 60_000;

export const run = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const { mode } = await ctx.runQuery(
      internal.sandboxIdlePause.getSettingsInternal,
      {},
    );
    if (mode === "off") return null;

    const repoIds = await ctx.runQuery(
      internal.sandboxCleanup.listVisibleGithubRepoIds,
      {},
    );
    const now = Date.now();
    const projectsSeen = new Set<string>();
    const running = new Set<string>();
    for (const repoId of repoIds) {
      try {
        const client = getSandboxClient(
          await resolveSandboxCredentialsOnly(ctx, repoId),
        );
        if (projectsSeen.has(client.accountKey)) continue;
        projectsSeen.add(client.accountKey);
        for await (const sandbox of client.list()) {
          if (sandbox.state !== "running") continue;
          if (foreignSandboxDeployment(sandbox.labels) !== null) continue;
          if (now - sandbox.stateChangedAt < MIN_RUNNING_MS) continue;
          running.add(sandbox.id);
        }
      } catch (error) {
        console.warn(
          `[sandboxLeakSweep] skip repo=${repoId}: ${errorMessage(error)}`,
        );
      }
    }

    const leaked = await ctx.runQuery(
      internal.sandboxIdlePause.listLeakedSandboxes,
      { sandboxIds: [...running] },
    );
    const verb = mode === "on" ? "stop" : "would-stop";
    for (const { sandboxId, repoId } of leaked) {
      console.log(
        `[sandboxLeakSweep] ${verb} sandbox=${sandboxId} repo=${repoId}`,
      );
      if (mode !== "on") continue;
      await ctx.runAction(internal.sandbox.stopSandbox, {
        sandboxId,
        repoId,
        guard: { kind: "unwanted" },
      });
    }
    console.log(
      `[sandboxLeakSweep] sweep mode=${mode} projects=${projectsSeen.size} running=${running.size} ${mode === "on" ? "stopped" : "would-stop"}=${leaked.length}`,
    );
    return null;
  },
});
