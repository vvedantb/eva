import { contentTypeForUpload } from "@eva/shared/attachmentLabels";
import {
  parsePreviewCommentAnchor,
  type PreviewCommentAnchor,
} from "@eva/shared/previewComments";

/**
 * Eva's preview-comments API, for a direct sandbox link.
 *
 * The proxy keeps a token (and the Convex site URL it works against) in an
 * HttpOnly cookie and hands them over at
 * `/__eva_preview_proxy/eva-comments`. The comment UI subscribes to Convex
 * with the token; the page script uses this HTTP API.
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
  unread: boolean;
  resolved: { at: number; byName: string } | null;
}

export interface EvaAttachment {
  url: string;
  contentType: string | null;
}

export interface EvaCommentInput {
  feedback: string;
  context: object;
  snapshot: string | undefined;
  attachments: string[];
}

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

export type PreviewCommentsOp = "list" | "send" | "upload" | "resolve" | "viewers";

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
    unread: typeof raw === "object" && raw ? Reflect.get(raw, "unread") === true : false,
    resolved: resolved
      ? { at: num(resolved, "at"), byName: str(resolved, "byName") }
      : null,
  };
}

export interface EvaCommentList {
  comments: EvaComment[];
  selectShortcut: string;
}

export async function listComments(session: EvaSession): Promise<EvaCommentList> {
  const data = await callPreviewCommentsApi(session, "list", {});
  const raw = typeof data === "object" && data ? Reflect.get(data, "comments") : null;
  const comments = Array.isArray(raw)
    ? raw.flatMap((item: unknown) => {
        const comment = parseComment(item);
        return comment ? [comment] : [];
      })
    : [];
  return { comments, selectShortcut: str(data, "selectShortcut") };
}

/** Someone else with this chat's preview open in a tab. */
export interface EvaViewer {
  id: string;
  name: string;
  color: string;
}

/** Reports this tab as open and returns the other people here. */
export async function reportViewer(
  session: EvaSession,
  sessionId: string,
): Promise<EvaViewer[]> {
  const data = await callPreviewCommentsApi(session, "viewers", { sessionId });
  const raw = typeof data === "object" && data ? Reflect.get(data, "viewers") : null;
  if (!Array.isArray(raw)) return [];
  return raw.map((item: unknown) => ({
    id: str(item, "id"),
    name: str(item, "name"),
    color: str(item, "color"),
  }));
}

export async function sendComment(
  session: EvaSession,
  input: EvaCommentInput,
): Promise<void> {
  await callPreviewCommentsApi(session, "send", input);
}

export async function uploadUrl(session: EvaSession): Promise<string> {
  const url = str(await callPreviewCommentsApi(session, "upload", {}), "url");
  if (!url) throw new Error("Eva could not be reached");
  return url;
}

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
