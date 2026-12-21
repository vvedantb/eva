import { z } from "zod";
import { CONVEX_ID_PATTERN } from "./mentionText";
import { messageTextPreview } from "./replyThreads";

export type ReplyBubble = { text: string; quotedMessageId?: string };

export type ReplyQuote = { messageId: string; text: string };

const REPLY_QUOTE_WORDS = 16;

export function replyPartOpenTag(messageId: string): string {
  return `<reply to="${messageId}">`;
}

export const REPLY_PART_CLOSE_TAG = "</reply>";

const REPLY_PART_PATTERN = /<reply to="([^"]*)">([\s\S]*?)<\/reply>/g;
const HAS_REPLY_PART = new RegExp(REPLY_PART_PATTERN.source);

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
 * One bubble per quoted message. A reply that quotes only one message posts
 * one bubble with no quote, unless `quoteSinglePart` keeps that quote.
 */
export function splitCoordinatorReply(
  content: string,
  canQuote: (messageId: string) => boolean,
  options: { quoteSinglePart: boolean } = { quoteSinglePart: false },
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
  if (quoted.size === 0 || (quoted.size === 1 && !options.quoteSinglePart)) {
    return [{ text: bubbles.map((bubble) => bubble.text).join("\n\n") }];
  }
  return bubbles;
}

export function replyQuoteText(content: string): string {
  return messageTextPreview(content, REPLY_QUOTE_WORDS) || "Attachment";
}
