import { useEffect, useState } from "react";
import { z } from "zod";
import { PREVIEW_FRAME_MESSAGE } from "@eva/shared/previewFrameMessages";
import { isFromFrame, postToFrame } from "@/lib/utils/frameMessaging";
import { isResolved } from "./PreviewCommentsDrawer";
import type { PreviewComment } from "./PreviewCommentCard";

const pinOpenMessage = z.object({
  type: z.literal(PREVIEW_FRAME_MESSAGE.commentPinOpen),
  id: z.string(),
});
const pinsSchema = z.array(
  z.object({
    id: z.string(),
    selector: z.string(),
    text: z.string().optional(),
    label: z.string(),
    pagePath: z.string(),
  }),
);
const pinsDetachedMessage = z.object({
  type: z.literal(PREVIEW_FRAME_MESSAGE.commentPinsDetached),
  ids: z.array(z.string()),
});

function showCard(id: string): void {
  const card = document.querySelector<HTMLElement>(
    `[data-testid="preview-comments-drawer"] [data-comment-id="${CSS.escape(id)}"]`,
  );
  if (!card) return;
  card.scrollIntoView({ block: "nearest", behavior: "smooth" });
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  card.animate(
    [
      { transform: "scale(1)" },
      { transform: "scale(1.02)" },
      { transform: "scale(1)" },
    ],
    { duration: 300, easing: "ease-out" },
  );
}

/** A pin click: which comment to show, and a count so the same pin can be clicked again. */
export interface PinFocus {
  id: string;
  seq: number;
}

/**
 * Shows the open comments as pins in the previewed page while the comments
 * drawer is open. The page draws and places them; it reports which comments
 * lost their element (detached) and which pin was clicked.
 */
export function usePreviewCommentPins({
  iframeElement,
  comments,
  shown,
}: {
  iframeElement: HTMLIFrameElement | null;
  comments: readonly PreviewComment[];
  shown: boolean;
}) {
  const [detached, setDetached] = useState<ReadonlySet<string>>(new Set());
  const [focus, setFocus] = useState<PinFocus | null>(null);
  const pins = shown
    ? comments.flatMap((comment) =>
        !isResolved(comment) && comment.selector
          ? [
              {
                id: comment.id,
                selector: comment.selector,
                text: comment.text,
                label: comment.author,
                pagePath: comment.pagePath,
              },
            ]
          : [],
      )
    : [];
  const pinsJson = JSON.stringify(pins);

  useEffect(() => {
    const message = {
      type: PREVIEW_FRAME_MESSAGE.commentPins,
      pins: pinsSchema.parse(JSON.parse(pinsJson)),
    };
    postToFrame(iframeElement, message);

    function onMessage(event: MessageEvent) {
      if (!isFromFrame(event, iframeElement)) return;
      if (typeof event.data !== "object" || event.data === null) return;
      if (Reflect.get(event.data, "type") === PREVIEW_FRAME_MESSAGE.annotateReady) {
        postToFrame(iframeElement, message);
        return;
      }
      const open = pinOpenMessage.safeParse(event.data);
      if (open.success) {
        setFocus((last) => ({ id: open.data.id, seq: (last?.seq ?? 0) + 1 }));
        window.requestAnimationFrame(() => showCard(open.data.id));
        return;
      }
      const lost = pinsDetachedMessage.safeParse(event.data);
      if (lost.success) setDetached(new Set(lost.data.ids));
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [iframeElement, pinsJson]);

  return { detached, focus };
}
