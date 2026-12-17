import type { ClipboardEvent, DragEvent } from "react";
import { usePromptInputAttachments } from "@vvedantb/ui";
import { pastedImageFiles } from "@eva/shared";
import { acceptAttachmentFiles } from "./attachmentMeta";

/**
 * A preview comment composer's files (the card and a thread reply), held in
 * the surrounding `PromptInputProvider`: `add` applies the chat's attachment
 * rules (toasts on a rejection), `pasteProps` takes pasted images, and
 * `dropProps` takes dropped files. `locked` (a send in flight) ignores new
 * files.
 */
export function useCommentFiles(locked: boolean) {
  const attachments = usePromptInputAttachments();
  const add = (files: File[]) => {
    if (files.length === 0 || locked) return;
    const accepted = acceptAttachmentFiles(files, attachments.files.length);
    if (accepted.length > 0) attachments.add(accepted);
  };
  return {
    files: attachments.files,
    clear: attachments.clear,
    add,
    pasteProps: {
      onPaste: (event: ClipboardEvent<HTMLElement>) => {
        const images = pastedImageFiles(event.clipboardData.files);
        if (images.length === 0) return;
        event.preventDefault();
        add(images);
      },
    },
    dropProps: {
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (event.dataTransfer.types.includes("Files")) event.preventDefault();
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        const dropped = Array.from(event.dataTransfer.files);
        if (dropped.length === 0) return;
        event.preventDefault();
        add(dropped);
      },
    },
  };
}
