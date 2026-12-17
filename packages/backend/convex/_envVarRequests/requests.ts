import { v } from "convex/values";
import { internal } from "../_generated/api";
import { rejectSandboxCaller } from "../_auth/sandboxIdentity";
import { internalMutation } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  assertMessageParentAccess,
  authMutation,
  internalAuthMutation,
  getRepoWithAccess,
  hasTeamAccess,
  authQuery,
} from "../functions";
import { envVarRequestFields, messageFields } from "../validators";
import { latestChatMessageId, resolveChatParent } from "../_chat/chatParent";
import { chatEntityKindValidator } from "../_validators/enums";
import { declinedReply } from "./replies";
import { LIST_LIMIT } from "../_shared/readLimits";

const requestValidator = v.object({
  _id: v.id("envVarRequests"),
  _creationTime: v.number(),
  ...envVarRequestFields,
});

/**
 * Stores a pending request. Called by the `request_env_var` MCP tool, which
 * has already resolved and access-checked the chat, so this stays internal.
 */
export const create = internalMutation({
  args: {
    entityKind: chatEntityKindValidator,
    entityId: v.string(),
    key: envVarRequestFields.key,
    reason: envVarRequestFields.reason,
    scope: envVarRequestFields.scope,
    repoId: envVarRequestFields.repoId,
    otherRepo: envVarRequestFields.otherRepo,
    teamId: envVarRequestFields.teamId,
    sandboxId: envVarRequestFields.sandboxId,
  },
  returns: v.union(v.id("envVarRequests"), v.null()),
  handler: async (ctx, { entityKind, entityId, ...fields }) => {
    const parentId = await resolveChatParent(ctx.db, entityKind, entityId);
    if (!parentId) return null;
    const messageId = await latestChatMessageId(ctx.db, parentId);
    return await ctx.db.insert("envVarRequests", {
      ...fields,
      parentId,
      ...(messageId ? { messageId } : {}),
      status: "pending",
      createdAt: Date.now(),
    });
  },
});

/** Every request in one chat, for the transcript to place under its turn. */
export const listByParent = authQuery({
  args: { parentId: messageFields.parentId },
  returns: v.array(requestValidator),
  handler: async (ctx, args) => {
    await assertMessageParentAccess(ctx.db, args.parentId, ctx.userId);
    return await ctx.db
      .query("envVarRequests")
      .withIndex("by_parent", (q) => q.eq("parentId", args.parentId))
      .take(LIST_LIMIT);
  },
});

async function answer(
  ctx: MutationCtx,
  request: Doc<"envVarRequests">,
  status: "saved" | "declined",
): Promise<boolean> {
  if (request.status !== "pending") return false;
  await ctx.db.patch(request._id, { status, answeredAt: Date.now() });
  return true;
}

/** Commit the answer and encrypted value together before any live delivery. */
export const commitSave = internalAuthMutation({
  args: { requestId: v.id("envVarRequests"), encryptedValue: v.string() },
  returns: requestValidator,
  handler: async (ctx, args): Promise<Doc<"envVarRequests">> => {
    await rejectSandboxCaller(ctx);
    const request = await ctx.db.get(args.requestId);
    if (!request) throw new Error("This request no longer exists.");
    await assertMessageParentAccess(ctx.db, request.parentId, ctx.userId);
    if (!(await answer(ctx, request, "saved"))) {
      throw new Error("This request was already answered.");
    }
    const entry = { key: request.key, value: args.encryptedValue };
    if (request.scope === "team") {
      if (!request.teamId || !(await hasTeamAccess(ctx.db, request.teamId, ctx.userId))) {
        throw new Error("Team unavailable");
      }
      await ctx.runMutation(internal.teamEnvVars.upsertVarInternal, {
        ...entry, teamId: request.teamId,
      });
    } else {
      await getRepoWithAccess(ctx.db, request.repoId, ctx.userId);
      await ctx.runMutation(internal.repoEnvVars.upsertVarInternal, {
        ...entry, repoId: request.repoId,
      });
    }
    return { ...request, status: "saved", answeredAt: Date.now() };
  },
});

/** The user turns the request down. Returns the message to post to the agent. */
export const decline = authMutation({
  args: { requestId: v.id("envVarRequests") },
  returns: v.object({ reply: v.string() }),
  handler: async (ctx, args) => {
    const request = await ctx.db.get(args.requestId);
    if (!request) throw new Error("This request no longer exists.");
    await assertMessageParentAccess(ctx.db, request.parentId, ctx.userId);
    if (!(await answer(ctx, request, "declined"))) {
      throw new Error("This request was already answered.");
    }
    return { reply: declinedReply(request.key) };
  },
});
