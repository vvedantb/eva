// oxlint-disable-next-line no-restricted-imports -- The drawer syncs its width to the preview iframe over postMessage, an external system.
import { useEffect, type ComponentProps } from "react";
import { previewCommentsToolbarReserve } from "@eva/shared/previewOverlay";
import { PREVIEW_FRAME_MESSAGE } from "@eva/shared/previewFrameMessages";
import { ShortcutKbd } from "@/lib/components/ui/Kbd";
import { ReplyMentionInputProvider } from "@/lib/components/chat/replies/ReplyComposer";
import { renderCommentMentionInput } from "@/lib/components/tasks/_components/CommentMentionInput";
import {
  PreviewCommentsDrawer,
  usePreviewCommentsDrawerSize,
} from "@/lib/components/previewComments/PreviewCommentsDrawer";
import { PreviewCommentPopover } from "@/lib/components/previewComments/PreviewCommentPopover";
import { useIframeBox } from "@/lib/components/previewComments/useIframeBox";
import { isFromFrame, postToFrame } from "@/lib/utils/frameMessaging";

type DrawerProps = ComponentProps<typeof PreviewCommentsDrawer>;
type PopoverProps = ComponentProps<typeof PreviewCommentPopover>;

/**
 * The comments drawer over the Preview tab's iframe, with `#` data mentions
 * in its reply box. A body portal on the
 * iframe box: the iframe paints in the fixed z-40 host overlay, above the
 * pane. It tells the page how much of its right edge the drawer covers, so
 * the toolbar inside the iframe keeps left of it.
 */
export function HostedPreviewCommentsDrawer({
  iframeElement,
  ...props
}: Omit<DrawerProps, "box" | "size" | "selectShortcut"> & {
  iframeElement: HTMLIFrameElement | null;
}) {
  const box = useIframeBox(iframeElement);
  const size = usePreviewCommentsDrawerSize(box);
  const inset =
    box && size.width > 0
      ? Math.round(previewCommentsToolbarReserve(size.width, size.offset) / box.scale)
      : 0;
  useToolbarDrawerInset(iframeElement, inset);
  if (!box || box.width === 0 || box.height === 0) return null;
  return (
    <ReplyMentionInputProvider input={renderCommentMentionInput}>
      <PreviewCommentsDrawer
        {...props}
        box={box}
        size={size}
        selectShortcut={<ShortcutKbd id="previewSelectElement" />}
      />
    </ReplyMentionInputProvider>
  );
}

/** A pin's thread popover over the Preview tab's iframe. */
export function HostedPreviewCommentPopover({
  iframeElement,
  ...props
}: Omit<PopoverProps, "box" | "frameElement"> & {
  iframeElement: HTMLIFrameElement | null;
}) {
  const box = useIframeBox(iframeElement);
  if (!box || box.width === 0) return null;
  return (
    <ReplyMentionInputProvider input={renderCommentMentionInput}>
      <PreviewCommentPopover {...props} box={box} frameElement={iframeElement} />
    </ReplyMentionInputProvider>
  );
}

function useToolbarDrawerInset(
  iframeElement: HTMLIFrameElement | null,
  inset: number,
) {
  useEffect(() => {
    if (!iframeElement) return;
    const frame = iframeElement;
    const send = (value: number) =>
      postToFrame(frame, {
        type: PREVIEW_FRAME_MESSAGE.toolbarDrawerInset,
        inset: value,
      });
    send(inset);
    function onMessage(event: MessageEvent) {
      if (!isFromFrame(event, frame)) return;
      if (typeof event.data !== "object" || event.data === null) return;
      if (Reflect.get(event.data, "type") === PREVIEW_FRAME_MESSAGE.annotateReady) {
        send(inset);
      }
    }
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      send(0);
    };
  }, [iframeElement, inset]);
}
