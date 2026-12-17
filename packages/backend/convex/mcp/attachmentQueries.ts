import { v } from "convex/values";
import { internalQuery, type QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { assertMessageParentAccess, normalizeIdOrThrow } from "../functions";
import { newestChatRows } from "../_messages/taskEvents";

const contentTypeValidator = v.union(v.string(), v.null());

async function storedFile(ctx: QueryCtx, storageId: Id<"_storage">) {
  return await ctx.db.system.get("_storage", storageId);
}

async function canRead(
  ctx: QueryCtx,
  message: Doc<"messages">,
  userId: Id<"users">,
): Promise<boolean> {
  try {
    await assertMessageParentAccess(ctx.db, message.parentId, userId);
    return true;
  } catch {
    return false;
  }
}

/**
 * The files on a chat's newest user rows (people's uploads and files sent
 * on), newest first, for `list_chat_attachments`. Each file's `index` is its
 * place on its message: `{ messageId, index }` names it to forward it.
 */
export const listChatAttachments = internalQuery({
  args: { chatId: v.string(), userId: v.string(), limit: v.number() },
  returns: v.array(
    v.object({
      messageId: v.id("messages"),
      timestamp: v.number(),
      text: v.string(),
      files: v.array(
        v.object({
          index: v.number(),
          contentType: contentTypeValidator,
          size: v.union(v.number(), v.null()),
        }),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const chatId = normalizeIdOrThrow(ctx.db, "sessionChats", args.chatId, "Chat");
    const userId = normalizeIdOrThrow(ctx.db, "users", args.userId, "User");
    await assertMessageParentAccess(ctx.db, chatId, userId);
    const rows = await newestChatRows(ctx.db, chatId, args.limit, {
      kind: "topLevel",
    });
    const withFiles = rows.filter(
      (row) => row.role === "user" && (row.attachmentStorageIds?.length ?? 0) > 0,
    );
    return await Promise.all(
      withFiles.map(async (row) => ({
        messageId: row._id,
        timestamp: row.timestamp,
        text: row.content.slice(0, 200),
        files: await Promise.all(
          (row.attachmentStorageIds ?? []).map(async (storageId, index) => {
            const file = await storedFile(ctx, storageId);
            return {
              index,
              contentType: file?.contentType ?? null,
              size: file?.size ?? null,
            };
          }),
        ),
      })),
    );
  },
});

/**
 * The stored files that `{ messageId, index }` references name, each once,
 * when the user can read every message's chat. The first bad reference
 * fails the whole call, so nothing is forwarded by half.
 */
export const resolveAttachmentRefs = internalQuery({
  args: {
    userId: v.string(),
    refs: v.array(v.object({ messageId: v.string(), index: v.number() })),
  },
  returns: v.union(
    v.object({
      ok: v.literal(true),
      files: v.array(
        v.object({
          storageId: v.id("_storage"),
          contentType: contentTypeValidator,
        }),
      ),
    }),
    v.object({ ok: v.literal(false), error: v.string() }),
  ),
  handler: async (ctx, args) => {
    const userId = normalizeIdOrThrow(ctx.db, "users", args.userId, "User");
    const files: Array<{
      storageId: Id<"_storage">;
      contentType: string | null;
    }> = [];
    for (const ref of args.refs) {
      const messageId = ctx.db.normalizeId("messages", ref.messageId);
      const message = messageId ? await ctx.db.get(messageId) : null;
      if (!message || !(await canRead(ctx, message, userId))) {
        return {
          ok: false as const,
          error: `Message ${ref.messageId} was not found, or you cannot read its chat. Take ids from list_chat_attachments.`,
        };
      }
      const ids = message.attachmentStorageIds ?? [];
      const storageId = ids[ref.index];
      if (storageId === undefined) {
        return {
          ok: false as const,
          error: `Message ${ref.messageId} has ${ids.length} attachment(s), so index ${ref.index} does not exist. Indexes start at 0.`,
        };
      }
      const file = await storedFile(ctx, storageId);
      if (!file) {
        return {
          ok: false as const,
          error: `Attachment ${ref.index} of message ${ref.messageId} was deleted.`,
        };
      }
      if (files.some((known) => known.storageId === storageId)) continue;
      files.push({ storageId, contentType: file.contentType ?? null });
    }
    return { ok: true as const, files };
  },
});
