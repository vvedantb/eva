import { toolErrorResult, toolJsonResult } from "@vvedantb/server";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { MAX_CHAT_ATTACHMENTS } from "@eva/shared";
import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { defineTool, type EvaTool } from "./registry";
import { mcpGetContext, type McpCredentials } from "./toolShared";

const DEFAULT_SCAN = 50;
const MAX_SCAN = 200;

/**
 * `attachments` on `send_chat_message`, `create_task`, `create_and_run_task`
 * and each `create_tasks_batch` task: files already stored in Eva, named by
 * their message and place on it (`list_chat_attachments`).
 */
export const forwardAttachmentsArg = z
  .array(
    z.object({
      messageId: z
        .string()
        .min(1)
        .describe("The message that holds the file (list_chat_attachments)."),
      index: z
        .number()
        .int()
        .min(0)
        .describe("The file's place on that message, from 0."),
    }),
  )
  .max(MAX_CHAT_ATTACHMENTS)
  .optional()
  .describe(
    `Files to send on, at most ${MAX_CHAT_ATTACHMENTS}: each by messageId and index from list_chat_attachments. Any file type. The receiver gets them in its sandbox exactly as files a person attached.`,
  );

export type ForwardAttachments = z.output<typeof forwardAttachmentsArg>;

async function copyFile(
  ctx: ActionCtx,
  file: { storageId: Id<"_storage">; contentType: string | null },
): Promise<Id<"_storage"> | null> {
  const blob = await ctx.storage.get(file.storageId);
  if (!blob) return null;
  return await ctx.storage.store(
    file.contentType ? new Blob([blob], { type: file.contentType }) : blob,
  );
}

async function deleteFiles(
  ctx: ActionCtx,
  storageIds: ReadonlyArray<Id<"_storage">>,
): Promise<void> {
  await Promise.all(storageIds.map((id) => ctx.storage.delete(id)));
}

/**
 * Copies the files each group names and hands `run` the new storage ids, one
 * list per group. A copy, not the same id: the receiving message or task owns
 * its files and may delete them (a removed queued message, a removed task
 * file), which must not delete the person's upload. Access is checked on
 * every message (`resolveAttachmentRefs`). When `run` fails, the copies go.
 */
export async function withForwardedAttachments(
  ctx: ActionCtx,
  userId: string,
  groups: ReadonlyArray<ForwardAttachments>,
  run: (storageIds: Id<"_storage">[][]) => Promise<CallToolResult>,
): Promise<CallToolResult> {
  const resolved = await Promise.all(
    groups.map((refs) =>
      refs === undefined || refs.length === 0
        ? Promise.resolve({ ok: true as const, files: [] })
        : ctx.runQuery(internal.mcp.attachmentQueries.resolveAttachmentRefs, {
            userId,
            refs,
          }),
    ),
  );
  const fileGroups = [];
  for (const group of resolved) {
    if (!group.ok) return toolErrorResult(group.error);
    fileGroups.push(group.files);
  }
  const copies = await Promise.all(
    fileGroups.map((files) => Promise.all(files.map((file) => copyFile(ctx, file)))),
  );
  const stored = copies.flat().filter((id): id is Id<"_storage"> => id !== null);
  if (stored.length !== copies.flat().length) {
    await deleteFiles(ctx, stored);
    return toolErrorResult("An attachment's file was deleted. List them again.");
  }
  const storageIds = copies.map((group) =>
    group.filter((id): id is Id<"_storage"> => id !== null),
  );
  let result: CallToolResult;
  try {
    result = await run(storageIds);
  } catch (error) {
    await deleteFiles(ctx, stored);
    throw error;
  }
  if (result.isError === true) await deleteFiles(ctx, stored);
  return result;
}

/** `list_chat_attachments`: the files people attached in the caller's chat. */
export function attachmentTools(
  credentials: McpCredentials,
  ctx: ActionCtx,
): EvaTool[] {
  return [
    defineTool({
      name: "list_chat_attachments",
      description: `The files (images, PDFs, any type) on the newest messages of the chat you are running in, newest first: each message's id, time and first words, and each file's index, type and size in bytes. To send files on to a task or chat, pass them as "attachments" ({ messageId, index }) to send_chat_message, create_task or create_tasks_batch. Read-only.`,
      mutating: false,
      input: {
        messages: z
          .number()
          .int()
          .min(1)
          .max(MAX_SCAN)
          .default(DEFAULT_SCAN)
          .describe(
            `How many of the newest messages to look through (default ${DEFAULT_SCAN}, max ${MAX_SCAN}).`,
          ),
      },
      handler: async ({ messages }) => {
        if (credentials.chatId === undefined) {
          return toolErrorResult(
            "Only an agent running in an Eva session, quick task or project chat has chat attachments.",
          );
        }
        const { userId } = await mcpGetContext(ctx, credentials.clerkUserId);
        const rows = await ctx.runQuery(
          internal.mcp.attachmentQueries.listChatAttachments,
          { chatId: credentials.chatId, userId, limit: messages },
        );
        return toolJsonResult({
          messages: rows,
          count: rows.reduce((sum, row) => sum + row.files.length, 0),
        });
      },
    }),
  ];
}
