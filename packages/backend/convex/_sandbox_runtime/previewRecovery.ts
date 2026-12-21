"use node";

import { measureServer } from "../_measure";

import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";
import { internalAction } from "../_generated/server";
import { internal } from "../_generated/api";
import { getSandboxHandle } from "./helpers";
import { launchPreviewDevServer } from "./sessions";
import { vercelAppListenPort } from "./vercelAppPorts";
import { sandboxOwnerKey } from "@eva/shared";
import { sessionOwner, sessionSandboxProfile } from "../_sessions/owner";

async function recoverSessionPreview(
  ctx: ActionCtx,
  args: { sandboxId: string; repoId: Id<"githubRepos">; expectedPort: number },
  session: Doc<"sessions">,
): Promise<null> {
  const status = session.status;
  if (status === "closed" || status === "stopping" || status === "starting")
    return null;
  // A coordinator's sandbox never runs the app, even when its preview URL is hit.
  if (!sessionSandboxProfile(sessionOwner(session)).runsServices) return null;

  const { devPort, devCommand } = session;
  if (devPort === undefined || devCommand === undefined) return null;
  if (vercelAppListenPort(devPort) !== args.expectedPort) return null;

  const [handle, repo] = await Promise.all([
    getSandboxHandle(ctx, args.repoId, args.sandboxId),
    ctx.runQuery(internal.githubRepos.getInternal, { id: args.repoId }),
  ]);
  if (handle.state !== "running") return null;

  console.log(
    `[sandbox] preview recovery: relaunching dev server sandbox=${args.sandboxId} port=${devPort}`,
  );
  const started = Date.now();
  await launchPreviewDevServer(
    handle,
    sandboxOwnerKey({ kind: "session", sessionId: session._id }),
    devCommand,
    devPort,
    repo?.rootDirectory ?? "",
  );
  await measureServer(ctx, "devLaunch", started);
  return null;
}

export const ensureSessionPreviewServices = internalAction({
  args: {
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
    expectedPort: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const session: Doc<"sessions"> | null = await ctx.runQuery(
      internal.sessions.getBySandboxInternal,
      { sandboxId: args.sandboxId },
    );
    if (session) return recoverSessionPreview(ctx, args, session);
    return null;
  },
});
