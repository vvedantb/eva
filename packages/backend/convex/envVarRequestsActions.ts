"use node";

import { randomUUID } from "node:crypto";
import { v } from "convex/values";
import type { ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { encryptValue } from "./encryption";
import { authAction } from "./functions";
import { getSandboxHandle } from "./_sandbox_runtime/helpers";
import { writeSandboxFile } from "./_sandbox_runtime/sandboxFiles";
import { RUNTIME_DIR, RUNTIME_ENV, renderEvaEnvFile } from "./_sandbox/vercelEnvFile";
import { gatewayManaged } from "./_sandbox/credentialGateway";
import { savedReply } from "./_envVarRequests/replies";

async function writeLive(
  ctx: ActionCtx,
  request: Doc<"envVarRequests">,
  value: string,
): Promise<boolean> {
  if (request.sandboxId === undefined || gatewayManaged(request.key)) return false;
  const handle = await getSandboxHandle(ctx, request.repoId, request.sandboxId);
  if (handle.state !== "running") return false;
  const tmp = `${RUNTIME_DIR}/eva-env-${randomUUID()}.sh`;
  await writeSandboxFile(handle, tmp, renderEvaEnvFile({ [request.key]: value }));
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
      encryptedValue: encryptValue(value),
    });
    const live = await writeLive(ctx, request, value).catch(() => false);
    return {
      reply: savedReply(request.key, request.scope, live, request.otherRepo),
    };
  },
});
