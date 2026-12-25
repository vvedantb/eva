import type { DatabaseReader } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { stripMentionTokens } from "../_mentions/resolveDocMentions";
import { stripSkillTokens } from "../_mentions/skillToken";
import { isTaskEvent } from "./taskEvents";

const PREVIEW_MAX_CHARS = 160;
const PREVIEW_SCAN_ROWS = 30;

type MessageParentId = Id<"sessionChats"> | Id<"sessions">;

export function formatMessagePreview(content: string): string {
  const stripped = stripSkillTokens(stripMentionTokens(content))
    .replace(/\s+/g, " ")
    .trim();
  if (stripped.length === 0) return "";
  if (stripped.length <= PREVIEW_MAX_CHARS) return stripped;
  return `${stripped.slice(0, PREVIEW_MAX_CHARS - 1)}…`;
}

export async function firstUserMessagePreview(
  db: DatabaseReader,
  parentId: MessageParentId,
): Promise<string | null> {
  const oldestFirst = db
    .query("messages")
    .withIndex("by_parent", (q) => q.eq("parentId", parentId))
    .order("asc");

  let scanned = 0;
  for await (const message of oldestFirst) {
    if (
      message.role === "user" &&
      message.isSystemAlert !== true &&
      !isTaskEvent(message)
    ) {
      const preview = formatMessagePreview(message.content);
      if (preview.length > 0) return preview;
    }
    scanned++;
    if (scanned >= PREVIEW_SCAN_ROWS) break;
  }
  return null;
}
