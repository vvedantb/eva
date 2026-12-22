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
import { AnnotationCommentCard } from "@/lib/components/previewComments/AnnotationCommentCard";
import { placeAnnotationCard } from "@/lib/components/previewComments/cardPlacement";
import { useAnnotationBridge } from "./useAnnotationBridge";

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
  repoId,
  onCommentSent,
  onSubmit,
}: {
  mode: boolean;
  repoId: Id<"githubRepos">;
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
      const iframeRect = iframe.getBoundingClientRect();
      const next = placeAnnotationCard(
        {
          left: iframeRect.left + pending.rect.left,
          top: iframeRect.top + pending.rect.top,
          width: pending.rect.width,
          height: pending.rect.height,
        },
        layer.getBoundingClientRect(),
        cardEl ? cardEl.offsetHeight : null,
      );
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
                  position={cardPosition}
                  repoId={repoId}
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
