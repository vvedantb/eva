import { EVA_MENTION_ITEM } from "./chatMessageRoute";
import { mentionsEva, withEvaMentionToken, type ChatMessageRoute } from "./evaMention";
import { CHIP_TOKEN_REGEX } from "./mentionText";
import type { PickerItem } from "./mentionPicker";
import { userInitials } from "./components/userInitials";

/** A preview annotation as the list shows it: queued until sent, then a message that can be resolved. */
export type PreviewCommentLike = { pagePath: string } & ({ kind: "queued" } | { kind: "message"; resolved?: object });

/** A preview path without its query, hash or trailing slash: the page comments group under. */
export function previewPagePathname(path: string): string {
  const pathname = path.split(/[?#]/)[0] ?? "/";
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

/** Done: someone marked it resolved. Queued comments are always open. */
export function isPreviewCommentResolved(comment: PreviewCommentLike): boolean {
  return comment.kind === "message" && comment.resolved !== undefined;
}

/** Messages in a comment's thread, the number on its pin: the comment and its replies. Queued comments have none yet. */
export function previewThreadMessageCount(comment: { kind: "queued" } | { kind: "message"; replies: number }): number {
  return comment.kind === "message" ? 1 + comment.replies : 1;
}

/** Comments grouped by their page, in first-seen order. */
export function groupPreviewCommentsByPage<T extends PreviewCommentLike>(comments: readonly T[]): { pagePath: string; comments: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const comment of comments) {
    const key = previewPagePathname(comment.pagePath);
    const group = groups.get(key);
    if (group) group.push(comment);
    else groups.set(key, [comment]);
  }
  return [...groups].map(([pagePath, group]) => ({ pagePath, comments: group }));
}

/**
 * Who a preview comment is for: the team, unless it mentions Eva as the
 * `@Eva` token (picked in the card) or as a typed "@Eva" (the drawer's reply
 * box has no picker). A team comment starts no turn; Eva reads it when next
 * woken.
 */
export function previewCommentRoute(content: string): ChatMessageRoute {
  return mentionsEva(withEvaMentionToken(content)) ? "wake" : "quiet";
}

/** The comment card's `@` picker: Eva, then the repo's teammates, as in a chat composer. */
export function previewCommentMentionItems(teammates: readonly PickerItem[]): PickerItem[] {
  return [EVA_MENTION_ITEM, ...teammates];
}

/**
 * Whether a preview comment's UI shows its element info (selector, tag,
 * component and the like): only when it has no screenshot, which already shows
 * where it points. The element info is still saved and sent to agents.
 */
export function showsPreviewElementInfo(screenshotUrl: string | null | undefined): boolean {
  return !screenshotUrl;
}

const FINGERPRINT_LENGTH = 120;

/** The element text a comment saves, so a pin can tell when its element changed. */
export function elementFingerprint(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, FINGERPRINT_LENGTH);
}

/**
 * Where a comment's pin stands on the live page: on its element, scrolled out
 * of view, or detached because the element is gone or its text changed.
 */
export type PreviewPinState = "attached" | "hidden" | "detached";

/** False when the element's first 120 characters of text differ from the saved ones. */
export function previewPinMatches(liveText: string, savedText: string | undefined): boolean {
  if (savedText === undefined) return true;
  return elementFingerprint(liveText) === savedText;
}

/** The web comments drawer and card copy. */
export const PREVIEW_COMMENTS_COPY = {
  title: "Comments",
  notePlaceholder: "Comment, or @Eva to make the change",
  submit: "Comment",
  reply: "Reply",
  viewReplies: (count: number) => (count === 1 ? "View 1 reply" : `View ${count} replies`),
  back: "Back",
  previousThread: "Previous comment",
  nextThread: "Next comment",
  close: "Close comments",
  threadReplyPlaceholder: "Reply…",
  sendReply: "Send reply",
  pageCard: (path: string) => `Open ${path}`,
  detached: "Element changed since this comment",
  replyPlaceholder: "Reply, or @Eva to make the change",
  selectElement: "Select element",
  noResolved: "No resolved comments.",
  noOpenOnPage: "No open comments on this page. Use Select element to add one.",
  noOpen: "No open comments. Use Select element to add one.",
  queued: "Queued, sends when Eva finishes",
  working: "Working…",
  resolve: "Resolve",
  reopen: "Reopen",
  view: "View",
  resolveFailed: "Could not resolve the comment",
  reopenFailed: "Could not reopen the comment",
};

/** Select element state: off, on for one comment, or on until turned off. */
export type PreviewSelectMode = "off" | "once" | "sticky";

/** What changed Select element: the toolbar button, the shortcut key, the drawer button, a sent comment, or Esc. */
export const PREVIEW_SELECT_EVENTS = ["button", "shortcut", "drawer", "commentSent", "exit"] as const;
export type PreviewSelectEvent = (typeof PREVIEW_SELECT_EVENTS)[number];

/**
 * Every short status the preview tools report. Eva shows them as its own
 * toasts; a direct link draws a matching toast in the page. Never inline in
 * the toolbar, so the toolbar width stays fixed.
 */
export const PREVIEW_TOAST_COPY = {
  posted: "Comment posted",
  sentToEva: "Sent to Eva",
  copiedForEva: "Copied for Eva",
  screenshotCopied: "Screenshot copied",
  screenshotDownloaded: "Screenshot downloaded",
  commentModeOn: (key: string) => `Comment mode on · ${key} to stop`,
  commentModeOff: "Comment mode off",
};

/** The toast the shortcut shows when it turns comment mode on or off. */
export function previewCommentModeNotice(next: PreviewSelectMode, key: string): string {
  return next === "sticky" ? PREVIEW_TOAST_COPY.commentModeOn(key) : PREVIEW_TOAST_COPY.commentModeOff;
}

/**
 * The one Select element rule, for Eva's preview and the injected direct-link
 * script. The buttons turn it on for one comment; the shortcut turns on a mode
 * that stays on after each comment until the key or Esc turns it off.
 */
export function nextPreviewSelectMode(mode: PreviewSelectMode, event: PreviewSelectEvent): PreviewSelectMode {
  switch (event) {
    case "button":
      return mode === "off" ? "once" : "off";
    case "shortcut":
      return mode === "sticky" ? "off" : "sticky";
    case "drawer":
      return mode === "off" ? "once" : mode;
    case "commentSent":
      return mode === "sticky" ? "sticky" : "off";
    case "exit":
      return "off";
  }
}

/** Select-element mode glow around the preview: one inset ring and soft glow, shared by Eva's wrapper and the injected overlay. Same blue as the injected element highlight. */
export const PREVIEW_SELECT_GLOW_SHADOW =
  "inset 0 0 0 2px rgb(59 130 246 / 0.85), inset 0 0 28px 2px rgb(59 130 246 / 0.35)";

/**
 * What the comments drawer shows: the list of top-level comments, or one
 * comment's thread. The web drawer, the direct-link drawer and the phone
 * sheet all move between the two the same way.
 */
export type PreviewCommentsView = { kind: "list" } | { kind: "thread"; id: string };

/**
 * The thread the up/down arrows step to: the comment before (-1) or after (1)
 * `id` in the list's order, or null at either end or when `id` is not listed.
 */
export function previewThreadStep(ids: readonly string[], id: string, step: -1 | 1): string | null {
  const index = ids.indexOf(id);
  if (index === -1) return null;
  return ids[index + step] ?? null;
}

/** A comment author's avatar letters from the display name the list sends. */
export function previewAuthorInitials(name: string): string {
  return userInitials({ fullName: name });
}

/** One run of comment text: plain, or an @mention, #mention or /skill chip. */
export type PreviewCommentTextPart = { kind: "text"; text: string } | { kind: "chip"; text: string };

/**
 * Comment text split into plain runs and chips, for surfaces with no
 * markdown renderer (the direct-link drawer). Stored chip tokens and a typed
 * "@Eva" both become chips, as the chat shows them.
 */
export function previewCommentTextParts(text: string): PreviewCommentTextPart[] {
  const parts: PreviewCommentTextPart[] = [];
  let last = 0;
  const source = withEvaMentionToken(text);
  for (const match of source.matchAll(CHIP_TOKEN_REGEX)) {
    const [whole, char, label] = match;
    const start = match.index;
    if (start > last) parts.push({ kind: "text", text: source.slice(last, start) });
    parts.push({ kind: "chip", text: `${char ?? ""}${label ?? ""}` });
    last = start + whole.length;
  }
  if (last < source.length) parts.push({ kind: "text", text: source.slice(last) });
  return parts;
}
