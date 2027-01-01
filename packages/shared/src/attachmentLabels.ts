import type { RecordingChapter } from "./recordingChapters";

export function filenameExtension(name: string): string {
  const lower = name.toLowerCase();
  const dot = lower.lastIndexOf(".");
  if (dot < 0) return "";
  return lower.slice(dot);
}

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

export const MAX_CHAT_ATTACHMENTS = 5;
export const MAX_CHAT_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export type AttachmentFileMeta = {
  mediaType?: string;
  filename?: string;
};

export type AttachmentRejection = "max_files" | "max_file_size";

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

export function pastedImageFiles<T extends { type: string }>(
  files: Iterable<T>,
): T[] {
  return [...files].filter((file) => isImageContentType(file.type));
}

export const COMPOSER_PLUS_MENU_COPY = {
  trigger: "Add to message",
  attachFiles: "Attach files",
} as const;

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

export function attachmentExtensionForMimeType(mimeType: string): string {
  const type = normalizeContentType(mimeType);
  const known = SANDBOX_EXTENSIONS[type];
  if (known) return known;
  return type.startsWith("image/") ? ".png" : ".bin";
}

/** `turnId` keeps the files of chats that share one sandbox apart. */
export function attachmentSandboxPath(
  turnId: string,
  index: number,
  extension: string,
): string {
  return `/tmp/eva-attachment-${turnId}-${index}${extension}`;
}

export function buildAttachmentPromptNote(paths: readonly string[]): string {
  if (paths.length === 0) return "";
  const list = paths.map((p) => `- ${p}`).join("\n");
  return `\n\n---\nThe user attached the following file(s). Read them before responding; convert documents such as .docx or .pdf with a shell tool if your file-reading tool cannot open them:\n${list}`;
}

export type AttachmentFileKind = "markdown" | "html" | "text" | "file";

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

export function isTextAttachment(
  filename: string | undefined,
  contentType: string | null | undefined,
): boolean {
  return attachmentFileKind(filename, contentType) !== "file";
}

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

export type ResolvedMediaEntry = {
  url: string | null;
  contentType: string | null;
  name?: string | null;
  chapters?: RecordingChapter[];
};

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

export type AgentMediaItem = { url: string; caption: string | null };
export type RecordingItem = AgentMediaItem & { chapters: RecordingChapter[] };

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

export function splitAgentMedia(entries: readonly ResolvedMediaEntry[]): {
  videos: RecordingItem[];
  images: AgentMediaItem[];
} {
  const videos: RecordingItem[] = [];
  const images: AgentMediaItem[] = [];
  for (const entry of entries) {
    if (!entry.url) continue;
    const item = { url: entry.url, caption: mediaCaption(entry.name) };
    if (entry.contentType?.startsWith("video/")) {
      videos.push({ ...item, chapters: entry.chapters ?? [] });
    } else {
      images.push(item);
    }
  }
  return { videos, images };
}
