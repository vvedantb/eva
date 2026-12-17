// oxlint-disable-next-line no-restricted-imports -- A click inside the preview iframe never reaches this document; the popover listens for the iframe taking focus.
import { useEffect, useEffectEvent } from "react";
import { Popover, PopoverAnchor, PopoverContent } from "@vvedantb/ui";
import { PREVIEW_COMMENTS_DRAWER } from "@eva/shared/previewOverlay";
import { PreviewCommentThread } from "./PreviewCommentThread";
import { useIframeBox } from "./useIframeBox";
import type { PreviewComment } from "./PreviewCommentCard";
import type { FrameRect } from "./usePreviewCommentPins";

type MessageComment = Extract<PreviewComment, { kind: "message" }>;

/**
 * A pin's thread in a popover beside the pin, drawn by Eva over the preview
 * iframe: the page inside has no Eva session. `rect` is the pin's box in the
 * iframe's own px; a device-sized preview is scaled, so it is mapped to this
 * page through the iframe's box. Escape, a click outside, or a click into the
 * page closes it. A pin only shows on its own page, so the page card is
 * never a link here.
 */
export function PreviewPinThreadPopover({
  iframeElement,
  comment,
  rect,
  detached,
  onClose,
}: {
  iframeElement: HTMLIFrameElement;
  comment: MessageComment;
  rect: FrameRect;
  detached: boolean;
  onClose: () => void;
}) {
  const box = useIframeBox(iframeElement);
  useCloseOnFrameFocus(iframeElement, onClose);
  if (!box || box.width === 0) return null;
  const scale = iframeElement.clientWidth / box.width || 1;
  return (
    <Popover
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <PopoverAnchor asChild>
        <div
          aria-hidden
          className="pointer-events-none fixed"
          style={{
            left: box.left + rect.left / scale,
            top: box.top + rect.top / scale,
            width: rect.width / scale,
            height: rect.height / scale,
          }}
        />
      </PopoverAnchor>
      <PopoverContent
        data-testid="preview-pin-thread"
        side="right"
        align="start"
        sideOffset={PREVIEW_COMMENTS_DRAWER.insetPx}
        collisionPadding={PREVIEW_COMMENTS_DRAWER.insetPx}
        className="flex flex-col overflow-hidden p-0"
        style={{
          width: PREVIEW_COMMENTS_DRAWER.popoverPx,
          maxHeight: `min(${PREVIEW_COMMENTS_DRAWER.popoverMaxHeightPx}px, var(--radix-popover-content-available-height))`,
        }}
      >
        <PreviewCommentThread
          comment={comment}
          detached={detached}
          steps={undefined}
          onOpenPage={undefined}
          onClose={onClose}
        />
      </PopoverContent>
    </Popover>
  );
}

function useCloseOnFrameFocus(
  iframeElement: HTMLIFrameElement,
  onClose: () => void,
) {
  const close = useEffectEvent(onClose);
  useEffect(() => {
    function onBlur() {
      window.setTimeout(() => {
        if (document.activeElement === iframeElement) close();
      });
    }
    window.addEventListener("blur", onBlur);
    return () => window.removeEventListener("blur", onBlur);
  }, [iframeElement]);
}
