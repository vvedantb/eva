/** The file name's extension, lower case with its dot (`.md`), or "". */
export function filenameExtension(name: string): string {
  const lower = name.toLowerCase();
  const dot = lower.lastIndexOf(".");
  if (dot < 0) return "";
  return lower.slice(dot);
}

/** The MIME type without parameters, lower case (`text/html; charset=utf-8` → `text/html`). */
export function normalizeContentType(
  contentType: string | null | undefined,
): string {
  return (contentType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
}

export function isImageContentType(
  contentType: string | null | undefined,
): boolean {
  return normalizeContentType(contentType).startsWith("image/");
}

/**
 * The limits every composer (web and phone) and every task applies to a
 * user-attached file. Any file type is allowed: each attachment is written
 * into the sandbox and the prompt names its path (`buildAttachmentPromptNote`).
 */
export const MAX_CHAT_ATTACHMENTS = 5;
export const MAX_CHAT_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** The subset of file metadata the attachment rules need, from any source. */
export type AttachmentFileMeta = {
  mediaType?: string;
  filename?: string;
};

/** Why a picked, pasted or dropped file was not attached. */
export type AttachmentRejection = "max_files" | "max_file_size";

/**
 * Splits new files into the ones a composer accepts, given how many it already
 * holds, and the kinds of rejection (each once). Every composer, the preview
 * comment cards included, applies this one rule.
 */
export function splitAttachmentFiles<T extends { size: number }>(
  files: readonly T[],
  currentCount: number,
): { accepted: T[]; rejections: AttachmentRejection[] } {
  const rejections = new Set<AttachmentRejection>();
  const accepted: T[] = [];
  for (const file of files) {
    if (file.size > MAX_CHAT_ATTACHMENT_BYTES) {
      rejections.add("max_file_size");
    } else if (currentCount + accepted.length >= MAX_CHAT_ATTACHMENTS) {
      rejections.add("max_files");
    } else {
      accepted.push(file);
    }
  }
  return { accepted, rejections: [...rejections] };
}

/**
 * The images in a paste. A paste attaches images only; other files come
 * through the "+" menu or a drop. Every composer that takes pasted images
 * (chat, preview comment cards and thread replies) applies this rule.
 */
export function pastedImageFiles<T extends { type: string }>(
  files: Iterable<T>,
): T[] {
  return [...files].filter((file) => isImageContentType(file.type));
}

/**
 * The composer "+" menu's copy: the trigger's label and its attach item.
 * The chat composer and the preview comment composers (card and thread
 * reply, in both apps and the injected preview script) use the same words.
 */
export const COMPOSER_PLUS_MENU_COPY = {
  trigger: "Add to message",
  attachFiles: "Attach files",
} as const;

/**
 * Toast copy for a rejected attachment. `accept` comes only from a picker
 * given an accept list (the image-only ones).
 */
export function chatAttachmentErrorMessage(err: {
  code: "max_files" | "max_file_size" | "accept";
}): string {
  switch (err.code) {
    case "max_files":
      return `You can attach up to ${MAX_CHAT_ATTACHMENTS} files.`;
    case "max_file_size":
      return "Attachments must be 10 MB or smaller.";
    case "accept":
      return "Only images can be attached here.";
  }
}

/**
 * Content type to store the blob under. Prefers what the source declared, then
 * what the blob reports, then the filename extension.
 */
export function contentTypeForUpload(
  file: AttachmentFileMeta,
  blobType: string,
): string {
  const declared = file.mediaType?.trim();
  if (declared) return declared;
  if (blobType) return blobType;
  const ext = filenameExtension(file.filename ?? "");
  if (ext === ".htm") return "text/html";
  const match = Object.entries(SANDBOX_EXTENSIONS).find(
    ([, known]) => known === ext,
  );
  return match?.[0] ?? "application/octet-stream";
}

const SANDBOX_EXTENSIONS: Readonly<Record<string, string>> = {
  "image/jpeg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
  "image/png": ".png",
  "text/html": ".html",
  "text/markdown": ".md",
  "text/plain": ".txt",
  "text/csv": ".csv",
  "application/json": ".json",
  "application/pdf": ".pdf",
  "application/zip": ".zip",
  "application/x-zip-compressed": ".zip",
  "application/gzip": ".gz",
  "application/x-tar": ".tar",
  "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    ".docx",
  "application/vnd.ms-excel": ".xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "application/vnd.ms-powerpoint": ".ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation":
    ".pptx",
  "application/rtf": ".rtf",
};

/** The sandbox file extension for an attachment's content type; `.bin` when unknown. */
export function attachmentExtensionForMimeType(mimeType: string): string {
  const type = normalizeContentType(mimeType);
  const known = SANDBOX_EXTENSIONS[type];
  if (known) return known;
  return type.startsWith("image/") ? ".png" : ".bin";
}

/** Absolute sandbox path for the nth attachment of a turn. */
export function attachmentSandboxPath(index: number, extension: string): string {
  return `/tmp/eva-attachment-${index}${extension}`;
}

/** The prompt suffix that tells the agent where the attached files live. */
export function buildAttachmentPromptNote(paths: readonly string[]): string {
  if (paths.length === 0) return "";
  const list = paths.map((p) => `- ${p}`).join("\n");
  return `\n\n---\nThe user attached the following file(s). Read them before responding; convert documents such as .docx or .pdf with a shell tool if your file-reading tool cannot open them:\n${list}`;
}

/** The kind of a non-image attachment, for its icon. */
export type AttachmentFileKind = "markdown" | "html" | "text" | "file";

/** The kind of a non-image attachment, keyed by MIME type or extension. */
export function attachmentFileKind(
  filename: string | undefined,
  contentType: string | null | undefined,
): AttachmentFileKind {
  const type = normalizeContentType(contentType);
  const ext = filenameExtension(filename ?? "");
  if (
    type === "text/markdown" ||
    type === "text/x-markdown" ||
    ext === ".md" ||
    ext === ".markdown"
  ) {
    return "markdown";
  }
  if (type === "text/html" || ext === ".html" || ext === ".htm") return "html";
  if (type === "text/plain" || ext === ".txt") return "text";
  return "file";
}

/** True for the text kinds Eva can open in its text viewer (not images or other files). */
export function isTextAttachment(
  filename: string | undefined,
  contentType: string | null | undefined,
): boolean {
  return attachmentFileKind(filename, contentType) !== "file";
}

/** Display name for an attachment: its file name, else a name from its content type. */
export function labelForAttachment(
  filename: string | undefined,
  contentType: string | null | undefined,
): string {
  if (filename?.trim()) return filename.trim();
  const type = normalizeContentType(contentType);
  if (type === "text/html") return "design.html";
  if (type === "text/markdown") return "spec.md";
  if (type === "text/plain") return "notes.txt";
  if (type.startsWith("image/")) return "Image";
  return "Attachment";
}

/** A stored attachment or capture, as `messages.listByParent` resolves it. */
export type ResolvedMediaEntry = {
  url: string | null;
  contentType: string | null;
  name?: string | null;
};

/**
 * A user message's attachments: the typed entries, else the legacy URL list
 * (images only, before content types were stored), without the ones whose
 * blob is gone.
 */
export function messageAttachments(message: {
  attachments?: ResolvedMediaEntry[];
  attachmentUrls?: Array<string | null>;
}): Array<{ url: string; contentType: string | null }> {
  const entries =
    message.attachments ??
    message.attachmentUrls?.map((url) => ({
      url,
      contentType: url ? "image/*" : null,
    })) ??
    [];
  return entries.flatMap((entry) =>
    entry.url ? [{ url: entry.url, contentType: entry.contentType }] : [],
  );
}

/**
 * The files on rows that show as system lines (files a coordinator or agent
 * forwarded with a message), one entry per row that has any, in row order.
 * They show under the line, so they stay visible while the text is folded.
 */
export function forwardedAttachments(
  rows: ReadonlyArray<{
    _id: string;
    attachments?: ResolvedMediaEntry[];
    attachmentUrls?: Array<string | null>;
  }>,
): Array<{
  messageId: string;
  attachments: Array<{ url: string; contentType: string | null }>;
}> {
  return rows.flatMap((row) => {
    const attachments = messageAttachments(row);
    return attachments.length > 0 ? [{ messageId: row._id, attachments }] : [];
  });
}

/**
 * A preview comment's images, in the one order every surface shows them: the
 * screenshot the comment took, then the comment's own attachments. The
 * screenshot is also sent as an attachment (so Eva sees it); one storage id
 * gives one URL, so that copy is dropped here.
 */
export function previewCommentImages(
  screenshotUrl: string | undefined,
  attachments: ReadonlyArray<{ url: string; contentType: string | null }>,
): Array<{ url: string; contentType: string | null }> {
  if (!screenshotUrl) return [...attachments];
  return [
    { url: screenshotUrl, contentType: "image/*" },
    ...attachments.filter((item) => item.url !== screenshotUrl),
  ];
}

/** A preview comment chat message's images under its bubble (`previewCommentImages`). */
export function previewCommentAttachments(message: {
  annotationSnapshotUrl?: string;
  attachments?: ResolvedMediaEntry[];
  attachmentUrls?: Array<string | null>;
}): Array<{ url: string; contentType: string | null }> {
  return previewCommentImages(
    message.annotationSnapshotUrl,
    messageAttachments(message),
  );
}

/** An agent capture ready to draw: its URL and caption. */
export type AgentMediaItem = { url: string; caption: string | null };

/**
 * A capture's caption from its sandbox file name: `empty-box-page.png` →
 * "Empty box page". Null when there is no name or nothing readable remains.
 */
export function mediaCaption(name: string | null | undefined): string | null {
  if (!name) return null;
  const words = name
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  if (!words) return null;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * An agent's captures split the one way Eva draws them: videos as players,
 * everything else as images in one carousel. Captures whose blob is gone are
 * left out.
 */
export function splitAgentMedia(entries: readonly ResolvedMediaEntry[]): {
  videos: AgentMediaItem[];
  images: AgentMediaItem[];
} {
  const videos: AgentMediaItem[] = [];
  const images: AgentMediaItem[] = [];
  for (const entry of entries) {
    if (!entry.url) continue;
    const item = { url: entry.url, caption: mediaCaption(entry.name) };
    if (entry.contentType?.startsWith("video/")) videos.push(item);
    else images.push(item);
  }
  return { videos, images };
}
