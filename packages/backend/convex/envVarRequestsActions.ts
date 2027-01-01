"use node";

import { randomUUID } from "node:crypto";
import { v } from "convex/values";
import type { ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { encryptValue } from "./encryption";
import { authAction } from "./functions";
import { getSandboxHandle } from "./_sandbox_runtime/helpers";
import { writeSandboxFile } from "./_sandbox_runtime/sandboxFiles";
import { RUNTIME_DIR, RUNTIME_ENV, renderEvaEnvFile } from "./_sandbox/evaEnvFile";
import { savedReply } from "./_envVarRequests/replies";

async function addToRunningSandbox(
  ctx: ActionCtx,
  sandbox: { repoId: Id<"githubRepos">; sandboxId: string },
  vars: Record<string, string>,
): Promise<boolean> {
  const handle = await getSandboxHandle(ctx, sandbox.repoId, sandbox.sandboxId);
  if (handle.state !== "running") return false;
  const tmp = `${RUNTIME_DIR}/eva-env-${randomUUID()}.sh`;
  await writeSandboxFile(handle, tmp, renderEvaEnvFile(vars));
  const result = await handle.exec(
    `cat ${tmp} >> ${RUNTIME_ENV}; status=$?; rm -f ${tmp}; exit $status`,
    { cwd: "/", timeoutSeconds: 15 },
  );
  return result.exitCode === 0;
}

/**
 * Saves the secret a user typed into a request card: encrypted into the repo
 * or team env vars, then into the live sandbox. Returns the message to post to
 * the agent; it names the key, never the value.
 */
export const save = authAction({
  args: { requestId: v.id("envVarRequests"), value: v.string() },
  returns: v.object({ reply: v.string() }),
  handler: async (ctx, args): Promise<{ reply: string }> => {
    const value = args.value.trim();
    if (value.length === 0) throw new Error("Enter a value.");
    const request = await ctx.runMutation(internal.envVarRequests.commitSave, {
      requestId: args.requestId,
      encryptedValue: await encryptValue(value),
    });
    const { repoId, sandboxId } = request;
    const live =
      sandboxId !== undefined &&
      (await addToRunningSandbox(ctx, { repoId, sandboxId }, { [request.key]: value }).catch(() => false));
    return {
      reply: savedReply(request.key, request.scope, live, request.otherRepo),
    };
  },
});

/**
 * Saves keys the user pasted into a message box: encrypted into the repo env
 * vars, then into the running sandbox of `inChat` (a chat, or a message of it).
 * A sandbox that does not run loads them on its next start.
 */
export const savePasted = authAction({
  args: {
    repoId: v.id("githubRepos"),
    inChat: v.optional(v.string()),
    secrets: v.array(v.object({ key: v.string(), value: v.string() })),
  },
  returns: v.null(),
  handler: async (ctx, { repoId, inChat, secrets }): Promise<null> => {
    const sandboxId: string | null = await ctx.runMutation(internal.envVarRequests.commitPasted, {
      repoId,
      inChat,
      secrets: await Promise.all(
        secrets.map(async ({ key, value }) => ({ key, encryptedValue: await encryptValue(value) })),
      ),
    });
    if (sandboxId !== null) {
      const vars = Object.fromEntries(secrets.map(({ key, value }) => [key, value]));
      await addToRunningSandbox(ctx, { repoId, sandboxId }, vars).catch(() => false);
    }
    return null;
  },
});
