import type { ThreadPost } from "@eva/shared/threadPrompt";
import type { DatabaseReader } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";

type ChatPostRow = Pick<
  Doc<"messages">,
  | "role"
  | "content"
  | "timestamp"
  | "userId"
  | "sentViaOrchestrator"
  | "systemSender"
  | "attachmentStorageIds"
  | "mediaStorageIds"
  | "imageStorageId"
  | "videoStorageId"
  | "mediaNames"
>;

function rowAttachments(row: ChatPostRow): string[] {
  const ids = [
    ...(row.attachmentStorageIds ?? []),
    ...(row.mediaStorageIds ?? []),
    ...(row.imageStorageId ? [row.imageStorageId] : []),
    ...(row.videoStorageId ? [row.videoStorageId] : []),
  ];
  return ids.map((id) => row.mediaNames?.[id] ?? "file");
}

export async function readChatPost(
  db: DatabaseReader,
  row: ChatPostRow,
  names: Map<Id<"users">, string>,
): Promise<ThreadPost> {
  const base = {
    at: row.timestamp,
    text: row.content,
    attachments: rowAttachments(row),
  };
  if (row.role === "assistant") return { ...base, author: { kind: "eva" } };
  if (
    row.userId === undefined ||
    row.sentViaOrchestrator === true ||
    row.systemSender !== undefined
  ) {
    return { ...base, author: { kind: "automated" } };
  }
  let name = names.get(row.userId);
  if (name === undefined) {
    const user = await db.get(row.userId);
    name = user?.fullName?.trim() || user?.firstName?.trim() || "Someone";
    names.set(row.userId, name);
  }
  return { ...base, author: { kind: "person", name } };
}

