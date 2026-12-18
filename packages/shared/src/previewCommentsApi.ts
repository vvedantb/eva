import { contentTypeForUpload } from "@eva/shared/attachmentLabels";
import {
  parsePreviewCommentAnchor,
  type PreviewCommentAnchor,
} from "@eva/shared/previewComments";

/**
 * Eva's preview-comments API, for a direct sandbox link.
 *
 * The proxy keeps a token (and the Convex site URL it works against) in an
 * HttpOnly cookie and hands both over at `/__eva_preview_proxy/eva-comments`.
 * With them the page can list, send and resolve comments for the one chat the
 * token names. No token (an old session, a sandbox with no chat) means no
 * Eva features: the toolbar then offers copy only.
 */

export interface EvaSession {
  token: string;
  site: string;
}

export interface EvaComment {
  kind: "message" | "queued";
  id: string;
  author: string;
  replies: number;
  feedback: string;
  element: string;
  pagePath: string;
  pageTitle: string;
  anchor: PreviewCommentAnchor | null;
  snapshotUrl: string;
  attachments: EvaAttachment[];
  timestamp: number;
  reply: { status: string; excerpt: string } | null;
  resolved: { at: number; byName: string } | null;
}

export interface EvaAttachment {
  url: string;
  contentType: string | null;
}

export interface EvaThreadReply {
  id: string;
  author: string;
  eva: boolean;
  text: string;
  attachments: EvaAttachment[];
  timestamp: number;
  working: boolean;
}

export interface EvaCommentInput {
  feedback: string;
  context: object;
  snapshot: string | undefined;
  attachments: string[];
}

import type { PickerItem } from "@eva/shared/mentionPicker";

const SESSION_PATH = "/__eva_preview_proxy/eva-comments";

function str(value: unknown, key: string): string {
  if (typeof value !== "object" || value === null) return "";
  const field = Reflect.get(value, key);
  return typeof field === "string" ? field : "";
}

function num(value: unknown, key: string): number {
  if (typeof value !== "object" || value === null) return 0;
  const field = Reflect.get(value, key);
  return typeof field === "number" ? field : 0;
}

export async function loadEvaSession(): Promise<EvaSession | null> {
  try {
    const response = await fetch(SESSION_PATH, { credentials: "same-origin" });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    const token = str(data, "token");
    const site = str(data, "site");
    return token && site ? { token, site } : null;
  } catch {
    return null;
  }
}

export type PreviewCommentsOp =
  | "list"
  | "send"
  | "upload"
  | "resolve"
  | "thread"
  | "reply"
  | "people";

/** One token API call; throws with the server's error message on a failure. */
export async function callPreviewCommentsApi(
  session: EvaSession,
  op: PreviewCommentsOp,
  body: object,
): Promise<unknown> {
  const response = await fetch(`${session.site}/preview-comments/${op}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${session.token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(str(data, "error") || "Eva could not be reached");
  }
  return data;
}

/** The objects in `value[key]`, or none when it is not an array. */
export function objectsAt(value: unknown, key: string): object[] {
  const raw =
    typeof value === "object" && value !== null ? Reflect.get(value, key) : null;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item: unknown): item is object => typeof item === "object" && item !== null,
  );
}

function attachmentsOf(value: unknown): EvaAttachment[] {
  const raw =
    typeof value === "object" && value !== null ? Reflect.get(value, "attachments") : null;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item: unknown) => {
    const url = str(item, "url");
    return url ? [{ url, contentType: str(item, "contentType") || null }] : [];
  });
}

function parseComment(raw: unknown): EvaComment | null {
  const kind = str(raw, "kind");
  if (kind !== "message" && kind !== "queued") return null;
  const reply = typeof raw === "object" && raw ? Reflect.get(raw, "reply") : null;
  const resolved =
    typeof raw === "object" && raw ? Reflect.get(raw, "resolved") : null;
  return {
    kind,
    id: str(raw, "id"),
    author: str(raw, "author") || "Someone",
    replies: num(raw, "replies"),
    feedback: str(raw, "feedback"),
    element: str(raw, "element"),
    pagePath: str(raw, "pagePath"),
    pageTitle: str(raw, "pageTitle"),
    anchor: typeof raw === "object" && raw ? parsePreviewCommentAnchor(raw) : null,
    snapshotUrl: str(raw, "snapshotUrl"),
    attachments: attachmentsOf(raw),
    timestamp: num(raw, "timestamp"),
    reply: reply ? { status: str(reply, "status"), excerpt: str(reply, "excerpt") } : null,
    resolved: resolved
      ? { at: num(resolved, "at"), byName: str(resolved, "byName") }
      : null,
  };
}

export async function listComments(session: EvaSession): Promise<EvaComment[]> {
  const data = await callPreviewCommentsApi(session, "list", {});
  const raw = typeof data === "object" && data ? Reflect.get(data, "comments") : null;
  if (!Array.isArray(raw)) return [];
  const out: EvaComment[] = [];
  for (const item of raw) {
    const comment = parseComment(item);
    if (comment) out.push(comment);
  }
  return out;
}

export async function sendComment(
  session: EvaSession,
  input: EvaCommentInput,
): Promise<void> {
  await callPreviewCommentsApi(session, "send", input);
}

/** A one-time storage upload URL, as `messages.generateUploadUrl` gives. */
export async function uploadUrl(session: EvaSession): Promise<string> {
  const url = str(await callPreviewCommentsApi(session, "upload", {}), "url");
  if (!url) throw new Error("Eva could not be reached");
  return url;
}

/**
 * Stores one file the way the chat composer does: Eva hands out a one-time
 * upload URL, the file goes straight to it, and the storage id comes back.
 */
export async function uploadAttachment(
  session: EvaSession,
  file: File,
): Promise<string> {
  const url = await uploadUrl(session);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": contentTypeForUpload(
        { mediaType: file.type, filename: file.name },
        file.type,
      ),
    },
    body: file,
  });
  const storageId = str(await response.json().catch(() => null), "storageId");
  if (!response.ok || !storageId) throw new Error("Upload failed");
  return storageId;
}

export async function setCommentResolved(
  session: EvaSession,
  id: string,
  resolved: boolean,
): Promise<void> {
  await callPreviewCommentsApi(session, "resolve", { id, resolved });
}

export async function listThread(
  session: EvaSession,
  id: string,
): Promise<EvaThreadReply[]> {
  const data = await callPreviewCommentsApi(session, "thread", { id });
  const raw = typeof data === "object" && data ? Reflect.get(data, "replies") : null;
  if (!Array.isArray(raw)) return [];
  return raw.map((item: unknown) => ({
    id: str(item, "id"),
    author: str(item, "author") || "Someone",
    eva: typeof item === "object" && item !== null && Reflect.get(item, "eva") === true,
    text: str(item, "text"),
    attachments: attachmentsOf(item),
    timestamp: num(item, "timestamp"),
    working:
      typeof item === "object" && item !== null && Reflect.get(item, "working") === true,
  }));
}

/** Replies in a thread; `attachments` are storage ids from `uploadAttachment`. */
export async function sendReply(
  session: EvaSession,
  id: string,
  content: string,
  attachments: string[],
): Promise<void> {
  await callPreviewCommentsApi(session, "reply", { id, content, attachments });
}

/** The `@` picker's teammates for the chat's repo (Eva is added by the card). */
export async function listPeople(session: EvaSession): Promise<PickerItem[]> {
  const data = await callPreviewCommentsApi(session, "people", {});
  const raw = typeof data === "object" && data ? Reflect.get(data, "people") : null;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item: unknown) => {
    const id = str(item, "id");
    const label = str(item, "label");
    const badge = str(item, "badge");
    return id && label ? [{ id, label, ...(badge ? { badge } : {}) }] : [];
  });
}
