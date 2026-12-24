import { citeMessage } from "@eva/shared/assistantCitation";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { formatMessagePreview } from "../_messages/preview";

/** Between the person's name and the request, in the title of an ask Eva sends for them. */
export const ASKS_VIA_EVA = " asks via Eva: ";

type Ask = Doc<"notifications">;

/** What the person is asked: the message without its opening mention of them, or the request Eva passed on. */
export function askText(
  ask: Pick<Ask, "title" | "message">,
  person: Doc<"users"> | null,
): string {
  const at = ask.title.indexOf(ASKS_VIA_EVA);
  if (at < 0) {
    const message = ask.message || ask.title;
    const opening = `@${person?.fullName?.trim()} `;
    return message.startsWith(opening) ? message.slice(opening.length) : message;
  }
  const request = ask.title.slice(at + ASKS_VIA_EVA.length);
  return ask.message ? `${request}: ${ask.message}` : request;
}

export async function askerName(
  db: DatabaseReader,
  ask: Pick<Ask, "askedBy">,
): Promise<string> {
  const asker = ask.askedBy ? await db.get(ask.askedBy) : null;
  return asker?.fullName?.trim() || "Someone";
}

const MESSAGE_SCAN = 50;

/**
 * The message behind an ask, matched by author and text: a mention is recorded
 * before its message, which can wait in the queue. Undefined while it does, and
 * for an ask Eva passed on.
 */
export async function askedMessage(
  db: DatabaseReader,
  chatId: Id<"sessionChats">,
  ask: Ask,
): Promise<{ messageId: Id<"messages">; text: string; sentAt: number } | undefined> {
  if (ask.askedBy === undefined || ask.message === undefined) return undefined;
  const after = await db
    .query("messages")
    .withIndex("by_parent_and_role", (q) =>
      q
        .eq("parentId", chatId)
        .eq("role", "user")
        .gte("_creationTime", ask._creationTime),
    )
    .take(MESSAGE_SCAN);
  const message = after.find(
    (row) =>
      row.userId === ask.askedBy &&
      row.replyTo === undefined &&
      formatMessagePreview(row.content) === ask.message,
  );
  const cited = message
    ? citeMessage(message, { currentUserId: undefined, teammates: new Map() })
    : null;
  return message && cited
    ? { messageId: message._id, text: cited.text, sentAt: message.timestamp }
    : undefined;
}
