// oxlint-disable-next-line no-restricted-imports -- Closing on a press outside, or on a click into the iframe, listens to the document and window, an external system.
import { useEffect, useEffectEvent } from "react";
import { createPortal } from "react-dom";
import {
  previewPagePathname,
  previewThreadStep,
} from "@eva/shared/previewComments";
import { previewThreadPopoverBox } from "@eva/shared/previewOverlay";
import type { PreviewComment } from "./PreviewCommentCard";
import { isResolved } from "./PreviewCommentsDrawer";
import { PreviewCommentThread } from "./PreviewCommentThread";
import type { PreviewBox } from "./useIframeBox";
import type { Id } from "@eva/backend";
import { usePortalTarget } from "@/lib/portalTarget";
import type { PinPopover } from "./pinTargets";

const pressesInsidePopoverTree = new WeakSet<Event>();

function focusOnMount(node: HTMLDivElement | null) {
  node?.focus({ preventScroll: true });
}

/**
 * A pin's thread beside the pin, over the preview box, while the drawer is
 * closed.
 * The arrows step through the page's open threads in place; Back opens the
 * drawer list (`onExpand`). It takes focus when it opens, so Escape reaches it
 * and a click into the page (the iframe taking focus) closes it, as does a
 * press anywhere else outside it.
 */
export function PreviewCommentPopover({
  box,
  frameElement,
  repoId,
  popover,
  comments,
  detached,
  previewPath,
  onStep,
  onExpand,
  onClose,
}: {
  box: PreviewBox;
  frameElement: HTMLIFrameElement | null;
  repoId: Id<"githubRepos"> | undefined;
  popover: PinPopover;
  comments: readonly PreviewComment[];
  detached: ReadonlySet<string>;
  previewPath: string;
  onStep: (id: string) => void;
  onExpand: () => void;
  onClose: () => void;
}) {
  const portalTarget = usePortalTarget();
  const comment = comments.find(
    (entry): entry is Extract<PreviewComment, { kind: "message" }> =>
      entry.kind === "message" && entry.id === popover.id,
  );
  usePopoverDismiss(frameElement, onClose);
  if (!comment) return null;
  const { scale } = box;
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
      key={comment.id}
      ref={focusOnMount}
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
        pressesInsidePopoverTree.add(event.nativeEvent);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <PreviewCommentThread
        key={comment.id}
        repoId={repoId}
        comment={comment}
        detached={detached.has(comment.id)}
        previous={previewThreadStep(ids, comment.id, -1)}
        next={previewThreadStep(ids, comment.id, 1)}
        onBack={onExpand}
        onStep={onStep}
        onView={undefined}
        onOpenPage={undefined}
        onClose={onClose}
      />
    </div>,
    portalTarget,
  );
}

function usePopoverDismiss(
  frameElement: HTMLIFrameElement | null,
  onClose: () => void,
) {
  const close = useEffectEvent(onClose);
  useEffect(() => {
    function onPress(event: PointerEvent) {
      if (!pressesInsidePopoverTree.has(event)) close();
    }
    function onBlur() {
      window.setTimeout(() => {
        if (frameElement && document.activeElement === frameElement) close();
      });
    }
    document.addEventListener("pointerdown", onPress);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("pointerdown", onPress);
      window.removeEventListener("blur", onBlur);
    };
  }, [frameElement]);
}
