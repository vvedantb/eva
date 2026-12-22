// oxlint-disable-next-line no-restricted-imports
import { useEffect, useEffectEvent, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import {
  previewPagePathname,
  previewThreadStep,
} from "@eva/shared/previewComments";
import { previewThreadPopoverBox } from "@eva/shared/previewOverlay";
import {
  CopyCommentLinkButton,
  previewCommentHref,
  usePreviewCommentLinks,
  type PreviewComment,
} from "./PreviewCommentCard";
import { isResolved } from "./PreviewCommentsDrawer";
import { ThreadView } from "@/lib/components/comments/ThreadView";
import { isFromPortal } from "./isFromPortal";
import { useDeletePreviewComment } from "./useDeletePreviewComment";
import type { PreviewBox } from "./useIframeBox";
import type { Id } from "@eva/backend";
import { usePortalTarget } from "@/lib/portalTarget";
import type { PinPopover } from "./pinTargets";

const pressesInsidePopoverTree = new WeakSet<Event>();

function keepOpen(event: ReactPointerEvent) {
  pressesInsidePopoverTree.add(event.nativeEvent);
}

function focusOnMount(node: HTMLDivElement | null) {
  node?.focus({ preventScroll: true });
}

export function PreviewCommentPopover({
  box,
  frameElement,
  chatId,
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
  chatId: Id<"sessionChats"> | undefined;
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
  const links = usePreviewCommentLinks(chatId);
  const { requestDelete, deleteDialog } = useDeletePreviewComment();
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
    <>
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
      onPointerDown={keepOpen}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !isFromPortal(event)) onClose();
      }}
    >
      <ThreadView
        key={comment.id}
        rootId={comment.id}
        repoId={repoId}
        active
        linkHref={(replyId) => previewCommentHref(links, comment.id, replyId)}
        detached={detached.has(comment.id)}
        actions={<CopyCommentLinkButton linkHref={previewCommentHref(links, comment.id)} />}
        previous={previewThreadStep(ids, comment.id, -1)}
        next={previewThreadStep(ids, comment.id, 1)}
        onBack={onExpand}
        onDelete={requestDelete}
        onStep={onStep}
        onClose={onClose}
      />
    </div>
    <div role="presentation" className="contents" onPointerDown={keepOpen}>
      {deleteDialog}
    </div>
    </>,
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
