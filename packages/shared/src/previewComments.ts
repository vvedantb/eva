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

/** False when the element's first 120 characters of text differ from the saved ones. */
export function previewPinMatches(liveText: string, savedText: string | undefined): boolean {
  if (savedText === undefined) return true;
  return elementFingerprint(liveText) === savedText;
}

/** A point on the page in CSS pixels from the document's top-left corner, so it holds through window scroll. */
export interface PreviewPagePoint {
  x: number;
  y: number;
}

/**
 * Everything a comment saves to find its element again. `selector` is the
 * readable CSS selector (ids and classes, so it can be weak, e.g. `div.m`);
 * `path` is the exact element chain from the root (`previewElementPath`);
 * `text` is the element's fingerprint (`elementFingerprint`); `point` is where
 * the person clicked. Comments made before `path` and `point` existed have
 * only `selector` and `text`.
 */
export interface PreviewCommentAnchor {
  selector?: string;
  path?: string;
  text?: string;
  point?: PreviewPagePoint;
}

/** A comment's anchor from its stored fields; null when nothing can place a pin (no selector, no point). */
export function previewCommentAnchor({ selector, path, text, point }: PreviewCommentAnchor): PreviewCommentAnchor | null {
  return selector || point ? { selector, path, text, point } : null;
}

/** Reads an anchor back from a frame message or the comments API; null when it holds nothing to place a pin with. */
export function parsePreviewCommentAnchor(value: object): PreviewCommentAnchor | null {
  const string = (key: string) => {
    const field: unknown = Reflect.get(value, key);
    return typeof field === "string" ? field : undefined;
  };
  const point: unknown = Reflect.get(value, "point");
  const x: unknown = typeof point === "object" && point ? Reflect.get(point, "x") : undefined;
  const y: unknown = typeof point === "object" && point ? Reflect.get(point, "y") : undefined;
  return previewCommentAnchor({
    selector: string("selector"),
    path: string("path"),
    text: string("text"),
    point: typeof x === "number" && typeof y === "number" ? { x, y } : undefined,
  });
}

/**
 * The element's exact place in the page: a `:root > body:nth-of-type(1) > …`
 * chain with an `nth-of-type` on every step. It matches one element by
 * construction and ignores ids and classes, so it survives class renames that
 * break `selector`.
 */
export function previewElementPath(element: Element): string {
  const steps: string[] = [];
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (!node.parentElement) {
      steps.unshift(":root");
      break;
    }
    let index = 1;
    for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
      if (sibling.localName === node.localName) index += 1;
    }
    steps.unshift(`${node.localName}:nth-of-type(${index})`);
  }
  return steps.join(" > ");
}

/** How a comment's pin is placed: on an element, at its saved point (element not found), or not at all. */
export type PreviewAnchorMatch =
  | { kind: "element"; element: Element }
  | { kind: "point"; point: PreviewPagePoint }
  | { kind: "missing" };

const TEXT_SEARCH_DEPTH = 8;

function uniqueMatch(root: Document, selector: string | undefined, text: string | undefined): Element | null {
  if (!selector) return null;
  let nodes: NodeListOf<Element>;
  try {
    nodes = root.querySelectorAll(selector);
  } catch {
    return null;
  }
  let match: Element | null = null;
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes.item(index);
    if (!previewPinMatches(node.textContent ?? "", text)) continue;
    if (match) return null;
    match = node;
  }
  return match;
}

/**
 * The one element whose fingerprint equals `text`, or null when none or more
 * than one has it. It walks the text nodes that could start that fingerprint
 * and climbs from each to the nearest element whose fingerprint matches, so
 * it reads each text node once instead of every element's whole text.
 */
function textMatch(root: Document, text: string): Element | null {
  if (!root.body) return null;
  const found = new Set<Element>();
  const walker = root.createTreeWalker(root.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const start = elementFingerprint(node.nodeValue ?? "");
    if (!start || !text.startsWith(start.slice(0, text.length))) continue;
    let element = node.parentElement;
    for (let depth = 0; element && depth < TEXT_SEARCH_DEPTH; depth += 1) {
      if (elementFingerprint(element.textContent ?? "") === text) {
        found.add(element);
        break;
      }
      element = element.parentElement;
    }
    if (found.size > 1) return null;
  }
  const [only] = found;
  return only ?? null;
}

/**
 * Finds a comment's element on the live page, in order: the selector when it
 * matches exactly one element with the saved text, then the element path, then
 * the one element with the saved text, then the saved click point. Comments
 * made before paths existed try only the selector, then the point. Callers
 * mark a comment whose match is not an element as not found on this page.
 */
export function resolvePreviewAnchor(anchor: PreviewCommentAnchor, root: Document): PreviewAnchorMatch {
  const element =
    uniqueMatch(root, anchor.selector, anchor.text) ??
    (anchor.path
      ? (uniqueMatch(root, anchor.path, anchor.text) ?? (anchor.text ? textMatch(root, anchor.text) : null))
      : null);
  if (element) return { kind: "element", element };
  return anchor.point ? { kind: "point", point: anchor.point } : { kind: "missing" };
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
  detached: "Element not found on this page",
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
