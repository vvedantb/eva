// oxlint-disable-next-line no-restricted-imports -- Closing on a press outside, or on a click into the iframe, listens to the document and window, an external system.
import { useEffect, useEffectEvent, useRef } from "react";
import { createPortal } from "react-dom";
import {
  previewPagePathname,
  previewThreadStep,
} from "@eva/shared/previewComments";
import { previewThreadPopoverBox } from "@eva/shared/previewOverlay";
import type { PreviewComment } from "./PreviewCommentCard";
import { isResolved } from "./PreviewCommentsDrawer";
import { PreviewCommentThread } from "./PreviewCommentThread";
import { useIframeBox } from "./useIframeBox";
import type { PinPopover } from "./usePreviewCommentPins";

/** Presses inside the popover's React tree, portals included (mention list, image viewer). */
const pressesInside = new WeakSet<Event>();

/**
 * A pin's thread beside the pin, over the preview, while the drawer is closed.
 * The arrows step through the page's open threads in place; Back opens the
 * drawer list (`onExpand`). It takes focus when it opens, so Escape reaches it
 * and a click into the page (the iframe taking focus) closes it, as does a
 * press anywhere else outside it.
 */
export function PreviewCommentPopover({
  iframeElement,
  popover,
  comments,
  detached,
  previewPath,
  onStep,
  onExpand,
  onClose,
}: {
  iframeElement: HTMLIFrameElement | null;
  popover: PinPopover;
  comments: readonly PreviewComment[];
  detached: ReadonlySet<string>;
  previewPath: string;
  onStep: (id: string) => void;
  onExpand: () => void;
  onClose: () => void;
}) {
  const box = useIframeBox(iframeElement);
  const comment = comments.find(
    (entry): entry is Extract<PreviewComment, { kind: "message" }> =>
      entry.kind === "message" && entry.id === popover.id,
  );
  const shown =
    box !== null &&
    iframeElement !== null &&
    comment !== undefined &&
    iframeElement.clientWidth > 0;
  const panel = usePopoverDismiss(iframeElement, popover.id, shown, onClose);
  if (!box || !iframeElement || !comment || !shown) {
    return null;
  }
  const scale = box.width / iframeElement.clientWidth;
  const place = previewThreadPopoverBox(
    {
      left: popover.pin.left * scale,
      top: popover.pin.top * scale,
      right: popover.pin.right * scale,
    },
    box.width,
    box.height,
  );
  const page = previewPagePathname(previewPath);
  const ids = comments.flatMap((entry) =>
    entry.kind === "message" &&
    !isResolved(entry) &&
    previewPagePathname(entry.pagePath) === page
      ? [entry.id]
      : [],
  );
  return createPortal(
    <div
      ref={panel}
      tabIndex={-1}
      data-testid="preview-comment-popover"
      className="fixed z-50 flex flex-col outline-none overflow-hidden rounded-surface bg-background smooth-shadow-ring-lg"
      style={{
        left: box.left + place.left,
        top: box.top + place.top,
        width: place.width,
        height: place.height,
      }}
      onPointerDown={(event) => {
        pressesInside.add(event.nativeEvent);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <PreviewCommentThread
        key={comment.id}
        comment={comment}
        detached={detached.has(comment.id)}
        previous={previewThreadStep(ids, comment.id, -1)}
        next={previewThreadStep(ids, comment.id, 1)}
        onBack={onExpand}
        onStep={onStep}
        onOpenPage={undefined}
        onClose={onClose}
      />
    </div>,
    document.body,
  );
}

function usePopoverDismiss(
  iframeElement: HTMLIFrameElement | null,
  id: string,
  shown: boolean,
  onClose: () => void,
) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useEffectEvent(onClose);
  useEffect(() => {
    if (shown) panel.current?.focus({ preventScroll: true });
  }, [id, shown]);
  useEffect(() => {
    function onPress(event: PointerEvent) {
      if (!pressesInside.has(event)) close();
    }
    function onBlur() {
      window.setTimeout(() => {
        if (iframeElement && document.activeElement === iframeElement) close();
      });
    }
    document.addEventListener("pointerdown", onPress);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("pointerdown", onPress);
      window.removeEventListener("blur", onBlur);
    };
  }, [iframeElement]);
  return panel;
}
