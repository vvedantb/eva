import { z } from "zod";
import { CONVEX_ID_PATTERN } from "./mentionText";
import { messageTextPreview } from "./replyThreads";

/**
 * One coordinator reply bubble. `quotedMessageId`: the person's message this
 * part answers; the bubble shows a quote of it.
 */
export type ReplyBubble = { text: string; quotedMessageId?: string };

/** The quote a split reply bubble stores: the answered message and its first words. */
export type ReplyQuote = { messageId: string; text: string };

const REPLY_QUOTE_WORDS = 16;

/**
 * The tag that opens one part of a coordinator reply. The coordinator wraps
 * each topic's answer in `<reply to="ID">…</reply>`; the backend stores each
 * part as its own bubble (`splitCoordinatorReply`).
 */
export function replyPartOpenTag(messageId: string): string {
  return `<reply to="${messageId}">`;
}

export const REPLY_PART_CLOSE_TAG = "</reply>";

const REPLY_PART_PATTERN = /<reply to="([^"]*)">([\s\S]*?)<\/reply>/g;
const HAS_REPLY_PART = new RegExp(REPLY_PART_PATTERN.source);

/** Whether a reply holds at least one `<reply to="ID">…</reply>` part. */
export function hasReplyParts(content: string): boolean {
  return HAS_REPLY_PART.test(content);
}

const messageIdSchema = z.string().trim().regex(CONVEX_ID_PATTERN);
const partTextSchema = z.string().trim().min(1);

function readPart(rawText: string, rawId?: string): ReplyBubble | null {
  const text = partTextSchema.safeParse(rawText);
  if (!text.success) return null;
  const id = messageIdSchema.safeParse(rawId);
  return id.success
    ? { text: text.data, quotedMessageId: id.data }
    : { text: text.data };
}

/**
 * The parts of a reply in order: each `<reply to="ID">` block, and any text
 * between or around the blocks as a part with no quote. A block with a
 * malformed id keeps its text and drops the quote. Empty parts drop out.
 */
export function parseReplyParts(content: string): ReplyBubble[] {
  const parts: ReplyBubble[] = [];
  const pushPart = (text: string, quotedMessageId?: string) => {
    const part = readPart(text, quotedMessageId);
    if (part) parts.push(part);
  };
  let cursor = 0;
  for (const match of content.matchAll(REPLY_PART_PATTERN)) {
    pushPart(content.slice(cursor, match.index));
    pushPart(match[2] ?? "", match[1]);
    cursor = match.index + match[0].length;
  }
  pushPart(content.slice(cursor));
  return parts;
}

/**
 * The bubbles one coordinator reply posts. A reply split into parts that
 * answer two or more different messages posts one bubble per part, each
 * quoting its message. Anything else (no parts, one answered message, or ids
 * that `canQuote` rejects) posts one bubble with no quote, with the tags
 * taken out. Next parts that answer the same message join into one bubble.
 */
export function splitCoordinatorReply(
  content: string,
  canQuote: (messageId: string) => boolean,
): ReplyBubble[] {
  if (!hasReplyParts(content)) return [{ text: content }];
  const bubbles: ReplyBubble[] = [];
  for (const part of parseReplyParts(content)) {
    const quotedMessageId =
      part.quotedMessageId !== undefined && canQuote(part.quotedMessageId)
        ? part.quotedMessageId
        : undefined;
    const last = bubbles[bubbles.length - 1];
    if (last && last.quotedMessageId === quotedMessageId) {
      last.text = `${last.text}\n\n${part.text}`;
    } else {
      bubbles.push(quotedMessageId ? { text: part.text, quotedMessageId } : { text: part.text });
    }
  }
  const quoted = new Set(bubbles.map((bubble) => bubble.quotedMessageId).filter((id) => id !== undefined));
  if (quoted.size < 2) {
    return [{ text: bubbles.map((bubble) => bubble.text).join("\n\n") }];
  }
  return bubbles;
}

/** The text a reply bubble quotes from the answered message: its first words, or "Attachment". */
export function replyQuoteText(content: string): string {
  return messageTextPreview(content, REPLY_QUOTE_WORDS) || "Attachment";
}
