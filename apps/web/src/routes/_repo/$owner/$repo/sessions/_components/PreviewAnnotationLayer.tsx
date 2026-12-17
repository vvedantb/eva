import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence } from "motion/react";
import { toast, useWebPreview, type PromptInputMessage } from "@vvedantb/ui";
import {
  annotationRef,
  buildAnnotationDisplay,
  buildAnnotationPrompt,
} from "../_utils/-previewAnnotation";
import type { Id } from "@eva/backend";
import type { AnnotationSubmit } from "@/lib/components/sandbox/annotationSend";
import { labelForAttachment } from "@/lib/components/attachments/attachmentMeta";
import { useUploadBlobs } from "@/lib/components/attachments/useUploadBlobs";
import {
  describeFailedAttachments,
  useUploadChatAttachments,
  type ChatAttachmentUploads,
} from "@/lib/components/chat/imageAttachments";
import { requestPreviewScreenshot } from "../_utils/previewScreenshot";
import { AnnotationCommentCard } from "./AnnotationCommentCard";
import { useAnnotationBridge } from "./useAnnotationBridge";

const CARD_WIDTH = 320;
const CARD_ESTIMATED_HEIGHT = 220;
const CARD_GAP = 8;

function useCommentSnapshot() {
  const upload = useUploadBlobs();
  return async (
    frame: HTMLIFrameElement | null,
  ): Promise<Id<"_storage"> | undefined> => {
    if (!frame) return undefined;
    const blob = await requestPreviewScreenshot(frame, "selection")
      .then((dataUrl) => fetch(dataUrl))
      .then((response) => response.blob())
      .catch(() => null);
    if (!blob) return undefined;
    const [storageId] = await upload([{ blob, contentType: blob.type }]);
    return storageId ?? undefined;
  };
}

/** The card's files, uploaded; a read failure counts as all of them failed. */
async function uploadCommentFiles(
  upload: ReturnType<typeof useUploadChatAttachments>,
  files: PromptInputMessage["files"],
): Promise<ChatAttachmentUploads> {
  if (files.length === 0) return { ids: [], failed: [] };
  return upload(files).catch(() => ({
    ids: [],
    failed: files.map((file) => ({
      name: labelForAttachment(file.filename, file.mediaType),
    })),
  }));
}

export function PreviewAnnotationLayer({
  mode,
  onCommentSent,
  onSubmit,
}: {
  mode: boolean;
  onCommentSent: () => void;
  onSubmit: AnnotationSubmit;
}) {
  const { iframeRef } = useWebPreview();
  const layerRef = useRef<HTMLDivElement | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const captureSnapshot = useCommentSnapshot();
  const uploadAttachments = useUploadChatAttachments();
  const { pending, clearPending } = useAnnotationBridge({
    iframeRef,
    mode,
  });

  const [cardPosition, setCardPosition] = useState<{
    left: number;
    top: number;
  } | null>(null);
  const [cardEl, setCardEl] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const layer = layerRef.current;
    const iframe = iframeRef.current;
    if (!pending || !layer || !iframe) {
      setCardPosition(null);
      return;
    }

    function place(): void {
      if (!pending || !layer || !iframe) return;
      const layerRect = layer.getBoundingClientRect();
      const iframeRect = iframe.getBoundingClientRect();
      const left =
        iframeRect.left + pending.rect.left + Math.min(pending.rect.width, 40);
      const top =
        iframeRect.top + pending.rect.top + pending.rect.height + CARD_GAP;
      const minLeft = layerRect.left + 8;
      const cardWidth = Math.min(CARD_WIDTH, window.innerWidth - 32);
      const maxLeft = Math.max(minLeft, layerRect.right - cardWidth - 8);
      const minTop = layerRect.top + 8;
      const cardHeight = cardEl ? cardEl.offsetHeight : CARD_ESTIMATED_HEIGHT;
      const maxTop = Math.max(minTop, layerRect.bottom - cardHeight - 8);
      const next = {
        left: Math.min(Math.max(minLeft, left), maxLeft),
        top: Math.min(Math.max(minTop, top), maxTop),
      };
      setCardPosition((prev) =>
        prev && prev.left === next.left && prev.top === next.top ? prev : next,
      );
    }

    place();

    if (!cardEl) return;
    const observer = new ResizeObserver(place);
    observer.observe(cardEl);
    return () => {
      observer.disconnect();
    };
  }, [pending, iframeRef, cardEl]);

  return (
    <div ref={layerRef} className="pointer-events-none absolute inset-0 z-10">
      {typeof document !== "undefined"
        ? createPortal(
            <AnimatePresence>
              {pending && cardPosition ? (
                <AnnotationCommentCard
                  cardRef={setCardEl}
                  context={pending.context}
                  position={cardPosition}
                  isSubmitting={isSubmitting}
                  onCancel={clearPending}
                  onSubmit={(feedback, files) => {
                    const { context } = pending;
                    setIsSubmitting(true);
                    void (async () => {
                      const [snapshot, uploads] = await Promise.all([
                        captureSnapshot(iframeRef.current),
                        uploadCommentFiles(uploadAttachments, files),
                      ]);
                      if (uploads.failed.length > 0) {
                        toast.error(
                          `Couldn't upload ${describeFailedAttachments(uploads.failed)}`,
                          {
                            id: "comment-attachments",
                            description: "Remove them or try again.",
                          },
                        );
                        return;
                      }
                      await onSubmit(
                        buildAnnotationDisplay(feedback, context),
                        buildAnnotationPrompt(feedback, context),
                        {
                          ...annotationRef(context),
                          ...(snapshot ? { snapshot } : {}),
                        },
                        uploads.ids.length > 0 ? uploads.ids : undefined,
                      );
                      clearPending();
                      onCommentSent();
                    })().finally(() => {
                      setIsSubmitting(false);
                    });
                  }}
                />
              ) : null}
            </AnimatePresence>,
            document.body,
          )
        : null}
    </div>
  );
}
