import { z } from "zod";
import { messageTextPreview } from "./replyThreads";

/** `captures`: file names of the task captures that move to where this part posts. */
export type ReplyBubble = { text: string; quotedMessageId?: string; captures?: string[] };

export type ReplyQuote = { messageId: string; text: string };

const REPLY_QUOTE_WORDS = 16;

const CAPTURE_SEPARATOR = ",";

/** Leaves out a file name the tag cannot carry; that capture stays in the main chat. */
export function replyPartOpenTag(messageId: string, captures: readonly string[] = []): string {
  const names = captures.filter((name) => !name.includes('"') && !name.includes(CAPTURE_SEPARATOR));
  return names.length === 0
    ? `<reply to="${messageId}">`
    : `<reply to="${messageId}" captures="${names.join(`${CAPTURE_SEPARATOR} `)}">`;
}

export const REPLY_PART_CLOSE_TAG = "</reply>";

const REPLY_PART_PATTERN = /<reply to="([^"]*)"(?:\s+captures="([^"]*)")?\s*>([\s\S]*?)<\/reply>/g;
const HAS_REPLY_PART = new RegExp(REPLY_PART_PATTERN.source);

export function hasReplyParts(content: string): boolean {
  return HAS_REPLY_PART.test(content);
}

const messageIdSchema = z.string().trim().min(1);
const partTextSchema = z.string().trim().min(1);

function captureNames(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(CAPTURE_SEPARATOR)
    .map((name) => name.trim())
    .filter((name) => name !== "");
}

function readPart(rawText: string, rawId?: string, rawCaptures?: string): ReplyBubble | null {
  const text = partTextSchema.safeParse(rawText);
  if (!text.success) return null;
  const id = messageIdSchema.safeParse(rawId);
  if (!id.success) return { text: text.data };
  const captures = captureNames(rawCaptures);
  return {
    text: text.data,
    quotedMessageId: id.data,
    ...(captures.length > 0 ? { captures } : {}),
  };
}

export function parseReplyParts(content: string): ReplyBubble[] {
  const parts: ReplyBubble[] = [];
  const pushPart = (text: string, quotedMessageId?: string, captures?: string) => {
    const part = readPart(text, quotedMessageId, captures);
    if (part) parts.push(part);
  };
  let cursor = 0;
  for (const match of content.matchAll(REPLY_PART_PATTERN)) {
    pushPart(content.slice(cursor, match.index));
    pushPart(match[3] ?? "", match[1], match[2]);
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
      if (quotedMessageId && part.captures) last.captures = [...(last.captures ?? []), ...part.captures];
    } else {
      bubbles.push(quotedMessageId ? { ...part, quotedMessageId } : { text: part.text });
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
