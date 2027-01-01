import { v } from "convex/values";
import { internal } from "../_generated/api";
import { rejectSandboxCaller } from "../_auth/sandboxIdentity";
import { internalMutation } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  assertMessageParentAccess,
  assertMessageReadAccess,
  authMutation,
  internalAuthMutation,
  getRepoWithAccess,
  hasTeamAccess,
  scopedListQuery,
} from "../functions";
import { envVarRequestFields, messageFields } from "../validators";
import { latestChatMessageId, resolveChatParent } from "../_chat/chatParent";
import { chatEntityKindValidator } from "../_validators/enums";
import { declinedReply } from "./replies";
import { LIST_LIMIT } from "../_shared/readLimits";
import { resolveOwningSession } from "../_sessionChats/helpers";
import { ENV_VAR_NAME } from "@eva/shared/envVars";

const requestValidator = v.object({
  _id: v.id("envVarRequests"),
  _creationTime: v.number(),
  ...envVarRequestFields,
});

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

export const listByParent = scopedListQuery({
  args: { parentId: messageFields.parentId },
  returns: v.array(requestValidator),
  handler: async (ctx, args) => {
    await assertMessageReadAccess(ctx, args.parentId);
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

/** Saves keys the user pasted, and returns the sandbox of the chat they pasted them in. */
export const commitPasted = internalAuthMutation({
  args: {
    repoId: v.id("githubRepos"),
    inChat: v.optional(v.string()),
    secrets: v.array(v.object({ key: v.string(), encryptedValue: v.string() })),
  },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args): Promise<string | null> => {
    await rejectSandboxCaller(ctx);
    await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
    const sandboxId = args.inChat
      ? await sandboxOfChat(ctx, args.inChat, args.repoId)
      : null;
    for (const { key, encryptedValue } of args.secrets) {
      if (!ENV_VAR_NAME.test(key)) throw new Error("Invalid secret name");
      await ctx.runMutation(internal.repoEnvVars.upsertVarInternal, {
        repoId: args.repoId, key, value: encryptedValue,
      });
    }
    return sandboxId;
  },
});

async function sandboxOfChat(
  ctx: MutationCtx & { userId: Id<"users"> },
  inChat: string,
  repoId: Id<"githubRepos">,
): Promise<string | null> {
  const messageId = ctx.db.normalizeId("messages", inChat);
  const parentId = messageId
    ? (await ctx.db.get(messageId))?.parentId
    : (ctx.db.normalizeId("sessionChats", inChat) ?? ctx.db.normalizeId("sessions", inChat));
  if (!parentId) throw new Error("Chat not found");
  await assertMessageParentAccess(ctx.db, parentId, ctx.userId);
  const session = await resolveOwningSession(ctx.db, parentId);
  return session?.repoId === repoId ? (session.sandboxId ?? null) : null;
}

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
