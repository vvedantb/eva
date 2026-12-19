import {
  IconFile,
  IconFileTypeTxt,
  IconHtml,
  IconMarkdown,
  type Icon,
} from "@tabler/icons-react";
import { toast } from "@vvedantb/ui";
import {
  attachmentFileKind,
  chatAttachmentErrorMessage,
  MAX_CHAT_ATTACHMENTS,
  splitAttachmentFiles,
  type AttachmentFileKind,
} from "@eva/shared";

export {
  chatAttachmentErrorMessage,
  contentTypeForUpload,
  isImageContentType,
  isTextAttachment,
  labelForAttachment,
  MAX_CHAT_ATTACHMENT_BYTES,
  MAX_CHAT_ATTACHMENTS,
  type AttachmentFileMeta,
} from "@eva/shared";

export const PASTE_ATTACHMENT_THRESHOLD_CHARS = 2000;

export function iconForAttachment(
  filename: string | undefined,
  contentType: string | null | undefined,
): Icon {
  return ATTACHMENT_ICONS[attachmentFileKind(filename, contentType)];
}

const ATTACHMENT_ICONS: Record<AttachmentFileKind, Icon> = {
  markdown: IconMarkdown,
  html: IconHtml,
  text: IconFileTypeTxt,
  file: IconFile,
};

export function acceptAttachmentFiles(
  files: File[],
  currentCount: number,
): File[] {
  const { accepted, rejections } = splitAttachmentFiles(files, currentCount);
  for (const code of rejections) {
    toast.error(chatAttachmentErrorMessage({ code }));
  }
  return accepted;
}

export function buildPastedTextFile(text: string): File {
  return new File([text], "pasted-text.txt", { type: "text/plain" });
}

export function attachPastedTextIfLarge(
  text: string,
  currentCount: number,
  add: (files: File[]) => void,
): boolean {
  if (text.length < PASTE_ATTACHMENT_THRESHOLD_CHARS) return false;
  if (currentCount >= MAX_CHAT_ATTACHMENTS) return false;
  add([buildPastedTextFile(text)]);
  return true;
}
