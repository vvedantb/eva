import { EVA_MENTION_ITEM } from "./chatMessageRoute";
import { mentionsEva, withEvaMentionToken, type ChatMessageRoute } from "./evaMention";
import { CHIP_TOKEN_REGEX } from "./mentionText";
import type { PickerItem } from "./mentionPicker";

export type PreviewCommentLike = { pagePath: string } & ({ kind: "queued" } | { kind: "message"; resolved?: object });

export function previewPagePathname(path: string): string {
  const pathname = path.split(/[?#]/)[0] ?? "/";
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

export function isPreviewCommentResolved(comment: PreviewCommentLike): boolean {
  return comment.kind === "message" && comment.resolved !== undefined;
}

export function previewThreadMessageCount(comment: { kind: "queued" } | { kind: "message"; replies: number }): number {
  return comment.kind === "message" ? 1 + comment.replies : 1;
}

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

export function previewCommentRoute(content: string): ChatMessageRoute {
  return mentionsEva(withEvaMentionToken(content)) ? "wake" : "quiet";
}

export function previewCommentMentionItems(teammates: readonly PickerItem[]): PickerItem[] {
  return [EVA_MENTION_ITEM, ...teammates];
}

const FINGERPRINT_LENGTH = 120;

export function elementFingerprint(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, FINGERPRINT_LENGTH);
}

export function previewPinMatches(liveText: string, savedText: string | undefined): boolean {
  if (savedText === undefined) return true;
  return elementFingerprint(liveText) === savedText;
}

export interface PreviewPagePoint {
  x: number;
  y: number;
}

export interface PreviewCommentAnchor {
  selector?: string;
  path?: string;
  text?: string;
  point?: PreviewPagePoint;
}

export function previewCommentAnchor({ selector, path, text, point }: PreviewCommentAnchor): PreviewCommentAnchor | null {
  return selector || point ? { selector, path, text, point } : null;
}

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

function uniqueTextMatch(root: Document, text: string): Element | null {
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

export function resolvePreviewAnchor(anchor: PreviewCommentAnchor, root: Document): PreviewAnchorMatch {
  const element =
    uniqueMatch(root, anchor.selector, anchor.text) ??
    (anchor.path
      ? (uniqueMatch(root, anchor.path, anchor.text) ?? (anchor.text ? uniqueTextMatch(root, anchor.text) : null))
      : null);
  if (element) return { kind: "element", element };
  return anchor.point ? { kind: "point", point: anchor.point } : { kind: "missing" };
}

export const PREVIEW_COMMENTS_COPY = {
  title: "Comments",
  sendsTo: "Sends to",
  notePlaceholder: "Comment, or @Eva to make the change",
  submit: "Comment",
  copyPlaceholder: "What should Eva change?",
  copySubmit: "Copy for Eva",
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
  held: (resumeAt: number) =>
    `Usage limit reached. Resumes at ${new Date(resumeAt).toISOString().slice(11, 16)} UTC`,
  working: "Working…",
  resolve: "Resolve",
  reopen: "Reopen",
  view: "View",
  resolveFailed: "Could not resolve the comment",
  answerFailed: "Could not send your answer",
  reopenFailed: "Could not reopen the comment",
  deleteTitle: "Delete this comment?",
  delete: "Delete",
  deleteFailed: "Could not delete the comment",
};

/** The card's note while a usage limit holds the comment. */
export function previewCommentHeldText(comment: { heldUntil?: number }): string | null {
  return comment.heldUntil === undefined ? null : PREVIEW_COMMENTS_COPY.held(comment.heldUntil);
}

/** What a delete did: `received` (Eva has the comment) and `replied` leave it in place. */
export type PreviewCommentRemoval = "deleted" | "received" | "replied";

export const PREVIEW_COMMENT_KEPT_TEXT: Record<Exclude<PreviewCommentRemoval, "deleted">, string> = {
  received: "Too late to delete. Eva already has this comment.",
  replied: "Too late to delete. This comment has replies.",
};

export type PreviewCommentWork = "queued" | "building" | "in_review" | "merged" | "in_preview";

/** A comment's status beside its time, and the hint that explains it. */
export interface PreviewCommentStatus {
  label: string;
  hint: string;
}

const PREVIEW_COMMENT_WORK_STATUS: Record<PreviewCommentWork, PreviewCommentStatus> = {
  queued: { label: "Assigned", hint: "A session has this but has not started." },
  building: { label: "Building", hint: "A session is working on this." },
  in_review: { label: "In review", hint: "The pull request is open." },
  merged: { label: "Merged", hint: "Merged, but not in the project preview yet." },
  in_preview: { label: "In preview", hint: "You can see this change in the project preview." },
};

/** Whether Eva has the comment yet, then how far her work on it is. */
export function previewCommentStatus(
  comment: { canDelete: boolean } & (
    | { kind: "queued" }
    | { kind: "message"; unsent: boolean; work?: PreviewCommentWork }
  ),
): PreviewCommentStatus | undefined {
  if (comment.kind === "message" && !comment.unsent) return comment.work && PREVIEW_COMMENT_WORK_STATUS[comment.work];
  return {
    label: "Not sent yet",
    hint: comment.canDelete ? "Eva has not received this. You can still delete it." : "Eva has not received this.",
  };
}

/** A one-tap ask to Eva about a comment she already has: the chip's label, and the reply it writes. */
export interface PreviewCommentRequest {
  kind: "cancel" | "undo";
  label: string;
  text: string;
}

const PREVIEW_COMMENT_REQUESTS: Record<PreviewCommentRequest["kind"], PreviewCommentRequest> = {
  cancel: {
    kind: "cancel",
    label: "Cancel this",
    text: "cancel this comment and undo any changes you made for it",
  },
  undo: { kind: "undo", label: "Undo this", text: "undo the changes you made for this comment" },
};

/** A reply that still holds the Cancel chip's words, which must reach Eva while she works. */
export function isPreviewCommentCancel(content: string): boolean {
  return content.includes(PREVIEW_COMMENT_REQUESTS.cancel.text);
}

/**
 * The request to offer in a comment's thread: cancel while Eva or a session
 * works on it, undo once she has answered. None for someone else's comment,
 * one Eva never got, a resolved or held one, or when it was the last thing asked.
 */
export function previewCommentRequest(
  comment: {
    mine: boolean;
    resolved?: object;
    heldUntil?: number;
    reply?: { status: "working" | "done" | "stopped" | "failed" };
    work?: PreviewCommentWork;
  },
  posts: readonly { eva: boolean; text: string }[],
): PreviewCommentRequest | null {
  if (!comment.mine || comment.resolved || comment.heldUntil !== undefined) return null;
  if (!comment.reply && !comment.work) return null;
  const lastAsk = posts.reduce((last, post) => (post.eva ? last : post.text), "");
  if (Object.values(PREVIEW_COMMENT_REQUESTS).some((request) => lastAsk.includes(request.text))) return null;
  const open =
    comment.reply?.status === "working" || comment.work === "queued" || comment.work === "building";
  return PREVIEW_COMMENT_REQUESTS[open ? "cancel" : "undo"];
}

export type PreviewSelectMode = "off" | "once" | "sticky";

export const PREVIEW_SELECT_EVENTS = ["button", "shortcut", "drawer", "commentSent", "exit"] as const;
export type PreviewSelectEvent = (typeof PREVIEW_SELECT_EVENTS)[number];

export const PREVIEW_TOAST_COPY = {
  posted: "Comment posted",
  sentToEva: "Sent to Eva",
  copiedForEva: "Copied for Eva",
  screenshotCopied: "Screenshot copied",
  screenshotDownloaded: "Screenshot downloaded",
  commentModeOn: (key: string) => `Comment mode on · ${key} to stop`,
  commentModeOff: "Comment mode off",
};

export function previewCommentModeNotice(next: PreviewSelectMode, key: string): string {
  return next === "sticky" ? PREVIEW_TOAST_COPY.commentModeOn(key) : PREVIEW_TOAST_COPY.commentModeOff;
}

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

export const PREVIEW_SELECT_GLOW_SHADOW =
  "inset 0 0 0 2px rgb(59 130 246 / 0.85), inset 0 0 28px 2px rgb(59 130 246 / 0.35)";

export type PreviewCommentsView = { kind: "list" } | { kind: "thread"; id: string };

export function previewThreadStep(ids: readonly string[], id: string, step: -1 | 1): string | null {
  const index = ids.indexOf(id);
  if (index === -1) return null;
  return ids[index + step] ?? null;
}

export type PreviewCommentTextPart = { kind: "text"; text: string } | { kind: "chip"; text: string };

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
