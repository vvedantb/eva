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

/**
 * A pin's thread beside the pin, over the preview, while the drawer is closed.
 * The arrows step through the page's open threads in place; Back opens the
 * drawer list (`onExpand`).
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
  if (!box || !iframeElement || !comment || iframeElement.clientWidth === 0) {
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
      data-testid="preview-comment-popover"
      className="fixed z-50 flex flex-col overflow-hidden rounded-surface bg-background smooth-shadow-ring-lg"
      style={{
        left: box.left + place.left,
        top: box.top + place.top,
        width: place.width,
        height: place.height,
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
