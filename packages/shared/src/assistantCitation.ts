import { messageTextPreview, threadRootContent } from "./replyThreads";
import { stripReviewCommentBlocks } from "./reviewCommentBlocks";
import { postTime } from "./threadPrompt";
import { isSystemSentMessage, type ChatUserAttribution } from "./teammateMessages";

export const ASSISTANT_CITATION_MAX_CHARS = 2_000;

export interface AssistantCitation {
  readonly id: string;
  readonly kind: "reply" | "cite";
  readonly author: "assistant" | "user";
  readonly messageId: string;
  readonly text: string;
  readonly from?: string;
  readonly sentAt?: number;
}

export type CitationMessageSegment =
  | { readonly kind: "text"; readonly id: string; readonly text: string }
  | {
      readonly kind: "citation";
      readonly id: string;
      readonly messageId: string;
      readonly text: string;
      readonly comment: string;
    };

const CITATION_BLOCK_PATTERN =
  /<cited_(assistant|user) messageId="([^"]*)"[^>]*>\n?([\s\S]*?)\n?<\/cited_\1>/g;
const MARKDOWN_LINK_PATTERN = /!?\[([^\]]+)\]\((?:https?:|\/)[^)\s]*\)/g;
const CITATION_COMMENT_SEPARATOR = "\n\nComment: ";

function escapeCitationText(value: string): string {
  return value.replaceAll("<", "\\u003c");
}

function unescapeCitationText(value: string): string {
  return value.replaceAll("\\u003c", "<");
}

function citationAttribute(name: string, value: string | undefined): string {
  return value ? ` ${name}="${value.replace(/["<>]/g, "")}"` : "";
}

export function parseCitationSegments(
  value: string,
): ReadonlyArray<CitationMessageSegment> {
  const segments: CitationMessageSegment[] = [];
  let cursor = 0;
  for (const match of value.matchAll(CITATION_BLOCK_PATTERN)) {
    const start = match.index;
    if (start > cursor) {
      segments.push({
        kind: "text",
        id: `cite-text:${cursor}`,
        text: value.slice(cursor, start),
      });
    }
    const body = match[3] ?? "";
    const split = body.indexOf(CITATION_COMMENT_SEPARATOR);
    segments.push({
      kind: "citation",
      id: `cite:${start}`,
      messageId: unescapeCitationText(match[2] ?? ""),
      text: unescapeCitationText(split < 0 ? body : body.slice(0, split)),
      comment:
        split < 0
          ? ""
          : unescapeCitationText(
              body.slice(split + CITATION_COMMENT_SEPARATOR.length),
            ),
    });
    cursor = start + match[0].length;
  }
  if (cursor < value.length) {
    segments.push({
      kind: "text",
      id: `cite-text:${cursor}`,
      text: value.slice(cursor),
    });
  }
  return segments;
}

export function citationPreview(citation: AssistantCitation): string {
  const collapsed = citation.text.replace(/\s+/g, " ").trim();
  return collapsed.length > 64 ? `${collapsed.slice(0, 64)}…` : collapsed;
}

export function formatCitationBlock(citation: AssistantCitation): string {
  const from = citationAttribute("from", citation.from);
  const at = citationAttribute(
    "at",
    citation.sentAt === undefined ? undefined : postTime(citation.sentAt),
  );
  return [
    `<cited_${citation.author} messageId="${escapeCitationText(citation.messageId)}"${from}${at}>`,
    escapeCitationText(citation.text.trim()),
    `</cited_${citation.author}>`,
  ].join("\n");
}

export function appendCitationsToPrompt(
  prompt: string,
  citations: ReadonlyArray<AssistantCitation>,
): string {
  if (citations.length === 0) return prompt;
  const blocks = citations.map(formatCitationBlock).join("\n\n");
  const trimmed = prompt.trim();
  return trimmed.length > 0 ? `${trimmed}\n\n${blocks}` : blocks;
}

export function createCitation(input: {
  messageId: string;
  text: string;
  kind?: AssistantCitation["kind"];
  author?: AssistantCitation["author"];
}): AssistantCitation | null {
  const text = input.text.replace(/\s+/g, " ").trim();
  if (text.length === 0 || text.length > ASSISTANT_CITATION_MAX_CHARS) {
    return null;
  }
  const messageId = input.messageId.trim();
  if (messageId.length === 0) return null;
  return {
    id: `cite:${messageId}:${text.slice(0, 24)}:${Date.now()}`,
    kind: input.kind ?? "cite",
    author: input.author ?? "assistant",
    messageId,
    text,
  };
}

type QuotableMessage = ChatUserAttribution & {
  readonly _id: string;
  readonly content: string;
  readonly isSystemAlert?: boolean;
};

export function canQuoteMessage(message: QuotableMessage): boolean {
  return (
    message.isSystemAlert !== true &&
    message.content.trim().length > 0 &&
    !isSystemSentMessage(message)
  );
}

interface ChatPeople {
  readonly currentUserId: string | null | undefined;
  readonly teammates: ReadonlyMap<
    string,
    { readonly fullName?: string; readonly firstName?: string }
  >;
}

function quotedSender(
  message: Pick<QuotableMessage, "role" | "userId">,
  { currentUserId, teammates }: ChatPeople,
): string | undefined {
  if (message.role === "assistant" || message.userId === undefined) {
    return undefined;
  }
  if (message.userId === currentUserId) return "me";
  const sender = teammates.get(message.userId);
  return sender?.fullName?.trim() || sender?.firstName?.trim() || undefined;
}

/** Quotes a whole message by its own words: earlier quotes and attached context stay out, and long text is cut. */
export function citeMessage(
  message: Pick<QuotableMessage, "_id" | "role" | "content" | "userId"> & {
    readonly timestamp: number;
  },
  chat: ChatPeople,
): AssistantCitation | null {
  const ownWords = parseCitationSegments(
    stripReviewCommentBlocks(threadRootContent(message.content)).text,
  )
    .map((segment) => (segment.kind === "text" ? segment.text : segment.comment))
    .join("\n")
    .replace(MARKDOWN_LINK_PATTERN, "$1");
  const text =
    messageTextPreview(ownWords, Infinity) || message.content.trim();
  const citation = createCitation({
    messageId: message._id,
    kind: "reply",
    author: message.role === "assistant" ? "assistant" : "user",
    text:
      text.length > ASSISTANT_CITATION_MAX_CHARS
        ? `${text.slice(0, ASSISTANT_CITATION_MAX_CHARS - 1)}…`
        : text,
  });
  return (
    citation && {
      ...citation,
      from: quotedSender(message, chat),
      sentAt: message.timestamp,
    }
  );
}

/** A message answers one message, so a new reply replaces the last one. Cited passages add up. */
export function addCitation(
  citations: ReadonlyArray<AssistantCitation>,
  citation: AssistantCitation,
): AssistantCitation[] {
  if (citation.kind === "reply") {
    return [citation, ...citations.filter((item) => item.kind !== "reply")];
  }
  const alreadyCited = citations.some(
    (item) =>
      item.kind === "cite" &&
      item.messageId === citation.messageId && item.text === citation.text,
  );
  return alreadyCited ? [...citations] : [...citations, citation];
}

export const DEMO_ASSISTANT_CITATION: AssistantCitation = {
  id: "cite-demo-1",
  kind: "cite",
  author: "assistant",
  messageId: "msg_demo_assistant",
  text: "The billing empty state should list the last four invoices, not a generic placeholder.",
};
