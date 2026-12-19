import { liveChatParentId } from "../_chat/chatParent";
import { v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  type DatabaseWriter,
} from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import {
  assertMessageParentAccess,
  authMutation,
  authQuery,
} from "../functions";
import { previewToolCallFields } from "../validators";
import { resolveChatParent } from "../_chat/chatParent";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { chatEntityKindValidator } from "../_validators/enums";
import { findMainChat } from "../_sessionChats/helpers";

export const RESULT_JSON_MAX_CHARS = 32_000;
export const ERROR_MAX_CHARS = 2_000;
const PENDING_PAGE_SIZE = 10;

export function capText(text: string, max: number): string {
  if (text.length <= max) return text;
  const marker = `…[truncated by Eva: ${text.length} characters, kept the first ${max}]`;
  return text.slice(0, Math.max(0, max - marker.length)) + marker;
}

const pendingCallValidator = v.object({
  _id: v.id("previewToolCalls"),
  kind: previewToolCallFields.kind,
  name: previewToolCallFields.name,
  argumentsJson: previewToolCallFields.argumentsJson,
  createdAt: previewToolCallFields.createdAt,
});

const callValidator = v.object({
  _id: v.id("previewToolCalls"),
  _creationTime: v.number(),
  ...previewToolCallFields,
});

export const listPending = authQuery({
  args: { parentId: v.union(v.id("sessionChats"), v.id("sessions"), v.id("projects")) },
  returns: v.array(pendingCallValidator),
  handler: async (ctx, args) => {
    await assertMessageParentAccess(ctx.db, args.parentId, ctx.userId);
    const sessionId = ctx.db.normalizeId("sessions", args.parentId);
    const chat = sessionId ? await findMainChat(ctx.db, sessionId) : null;
    const parentIds: Doc<"previewToolCalls">["parentId"][] = chat
      ? [args.parentId, chat._id]
      : [args.parentId];
    const pages = await Promise.all(
      parentIds.map((parentId) =>
        ctx.db
          .query("previewToolCalls")
          .withIndex("by_parent_status", (q) =>
            q.eq("parentId", parentId).eq("status", "pending"),
          )
          .order("asc")
          .take(PENDING_PAGE_SIZE),
      ),
    );
    const rows = pages
      .flat()
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, PENDING_PAGE_SIZE);
    return rows.map((row) => ({
      _id: row._id,
      kind: row.kind,
      ...(row.name !== undefined ? { name: row.name } : {}),
      ...(row.argumentsJson !== undefined
        ? { argumentsJson: row.argumentsJson }
        : {}),
      createdAt: row.createdAt,
    }));
  },
});

/**
 * Elects the one tab that runs a request. Several tabs can have the same chat
 * open; the mutation is serialisable, so exactly one sees "pending" and wins.
 */
export const claim = authMutation({
  args: { id: v.id("previewToolCalls"), clientId: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    const parentId = row && liveChatParentId(ctx.db, row.parentId);
    if (!row || parentId === null) return false;
    await assertMessageParentAccess(ctx.db, parentId, ctx.userId);
    if (row.status !== "pending") return false;
    await ctx.db.patch(row._id, {
      status: "claimed",
      claimedBy: args.clientId,
    });
    return true;
  },
});

/**
 * Records the page's answer. Only the claiming tab may write it, so a slow tab
 * that lost the race — or a row the MCP side already expired — is a no-op.
 */
export const complete = authMutation({
  args: {
    id: v.id("previewToolCalls"),
    clientId: v.string(),
    resultJson: v.optional(v.string()),
    error: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    const parentId = row && liveChatParentId(ctx.db, row.parentId);
    if (!row || parentId === null) return null;
    await assertMessageParentAccess(ctx.db, parentId, ctx.userId);
    if (row.status !== "claimed" || row.claimedBy !== args.clientId) {
      return null;
    }
    if (args.error !== undefined) {
      await ctx.db.patch(row._id, {
        status: "error",
        error: capText(args.error, ERROR_MAX_CHARS),
      });
      return null;
    }
    await ctx.db.patch(row._id, {
      status: "done",
      ...(args.resultJson !== undefined
        ? { resultJson: capText(args.resultJson, RESULT_JSON_MAX_CHARS) }
        : {}),
    });
    return null;
  },
});

export const create = internalMutation({
  args: {
    entityKind: chatEntityKindValidator,
    entityId: v.string(),
    kind: previewToolCallFields.kind,
    name: v.optional(v.string()),
    argumentsJson: v.optional(v.string()),
  },
  returns: v.union(v.id("previewToolCalls"), v.null()),
  handler: async (ctx, args): Promise<Id<"previewToolCalls"> | null> => {
    const parentId = await resolveChatParent(
      ctx.db,
      args.entityKind,
      args.entityId,
    );
    if (!parentId || !(await ctx.db.get(parentId))) return null;
    return await ctx.db.insert("previewToolCalls", {
      parentId,
      kind: args.kind,
      ...(args.name !== undefined ? { name: args.name } : {}),
      ...(args.argumentsJson !== undefined
        ? { argumentsJson: args.argumentsJson }
        : {}),
      status: "pending",
      createdAt: Date.now(),
    });
  },
});

export const get = internalQuery({
  args: { id: v.id("previewToolCalls") },
  returns: v.union(callValidator, v.null()),
  handler: async (ctx, args): Promise<Doc<"previewToolCalls"> | null> =>
    await ctx.db.get(args.id),
});

export const expire = internalMutation({
  args: { id: v.id("previewToolCalls"), error: v.string() },
  returns: v.union(v.literal("pending"), v.literal("claimed"), v.null()),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || (row.status !== "pending" && row.status !== "claimed")) {
      return null;
    }
    await ctx.db.patch(row._id, {
      status: "error",
      error: capText(args.error, ERROR_MAX_CHARS),
    });
    return row.status;
  },
});

export async function clearPreviewToolCallsForParent(
  db: DatabaseWriter,
  parentId: Doc<"previewToolCalls">["parentId"],
): Promise<void> {
  const rows = await readAllPages((cursor) =>
    pagedReader(db)
      .query("previewToolCalls")
      .withIndex("by_parent_status", (q) => q.eq("parentId", parentId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const row of rows) {
    await db.delete(row._id);
  }
}
