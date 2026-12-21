import type { ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";

export async function measureServer(
  ctx: Pick<ActionCtx, "runMutation">,
  name: "agentLaunch" | "sandboxWake" | "workspacePrepare" | "gitSync" | "devLaunch",
  started: number,
) {
  if (Math.random() >= 0.1) return;
  const value = Date.now() - started;
  await ctx.runMutation(internal.performanceMetrics.backend, { name, value }).catch(() => null);
}
