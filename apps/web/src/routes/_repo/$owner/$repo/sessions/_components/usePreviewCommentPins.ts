import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { z } from "zod";
import { api } from "@eva/backend";
import {
  PREVIEW_COMMENTS_COPY,
  previewCommentAnchor,
  previewThreadMessageCount,
  type PreviewCommentAnchor,
} from "@eva/shared/previewComments";
import { PREVIEW_FRAME_MESSAGE } from "@eva/shared/previewFrameMessages";
import { isFromFrame, postToFrame } from "@/lib/utils/frameMessaging";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { isResolved } from "./PreviewCommentsDrawer";
import type { PreviewComment } from "./PreviewCommentCard";

const frameRectSchema = z.object({
  top: z.number(),
  left: z.number(),
  width: z.number(),
  height: z.number(),
});
const pinOpenMessage = z.object({
  type: z.literal(PREVIEW_FRAME_MESSAGE.commentPinOpen),
  id: z.string(),
  rect: frameRectSchema.nullable(),
});
const pinResolveMessage = z.object({
  type: z.literal(PREVIEW_FRAME_MESSAGE.commentPinResolve),
  id: z.string(),
});
const anchorSchema = z.object({
  selector: z.string().optional(),
  path: z.string().optional(),
  text: z.string().optional(),
  point: z.object({ x: z.number(), y: z.number() }).optional(),
});
const pinsSchema = z.array(
  z.object({
    id: z.string(),
    anchor: anchorSchema,
    label: z.string(),
    pagePath: z.string(),
    messages: z.number(),
    text: z.string(),
    at: z.number(),
    thread: z.boolean(),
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

/** A pin's box in the iframe's own CSS px, as the page measured it. */
export type FrameRect = z.infer<typeof frameRectSchema>;

/** The thread a pin opened in a popover beside it, while the drawer is closed. */
export interface PinPopover {
  id: string;
  rect: FrameRect;
}

interface PendingReveal {
  id: string;
  anchor: PreviewCommentAnchor;
}

/**
 * Shows every open comment of the chat as a pin in the previewed page, with
 * the drawer open or closed. The page draws and places them; it reports which
 * comments' elements it cannot find on the current page (detached) and which
 * pin was clicked. With the drawer open, the click shows that comment in the
 * drawer (`focus`); with it closed, a posted comment's thread opens in a
 * popover beside the pin (`popover`), and a queued one opens the drawer at it
 * (`onPinOpen`). `reveal` (a comment's View) has the page scroll to the
 * element, or to the saved click point when the element is not found, and
 * ring it; with `afterLoad` it waits for the page the preview is navigating to.
 */
export function usePreviewCommentPins({
  iframeElement,
  comments,
  shown,
  drawerOpen,
  onPinOpen,
}: {
  iframeElement: HTMLIFrameElement | null;
  comments: readonly PreviewComment[];
  shown: boolean;
  drawerOpen: boolean;
  onPinOpen: () => void;
}) {
  const [detached, setDetached] = useState<ReadonlySet<string>>(new Set());
  const [focus, setFocus] = useState<PinFocus | null>(null);
  const [popover, setPopover] = useState<PinPopover | null>(null);
  if (popover && (!shown || drawerOpen)) setPopover(null);
  const handleOpen = useEffectEvent((id: string, rect: FrameRect | null) => {
    const comment = comments.find((entry) => entry.id === id);
    if (!drawerOpen && rect && comment?.kind === "message") {
      setPopover({ id, rect });
      return;
    }
    setPopover(null);
    onPinOpen();
    setFocus((last) => ({ id, seq: (last?.seq ?? 0) + 1 }));
    window.requestAnimationFrame(() => showCard(id));
  });
  const pendingReveal = useRef<PendingReveal | null>(null);
  const setResolved = useMutation(api.previewComments.setResolved);
  const handlePinResolve = useEffectEvent((id: string) => {
    const comment = comments.find((entry) => entry.id === id);
    if (comment?.kind !== "message") return;
    void catchMutationError(
      setResolved({ id: comment.id, resolved: true }),
      PREVIEW_COMMENTS_COPY.resolveFailed,
      "preview-comment-resolve",
    ).catch(() => {});
  });
  const pins = shown
    ? comments.flatMap((comment) => {
        const anchor = previewCommentAnchor(comment);
        return !isResolved(comment) && anchor
          ? [
              {
                id: comment.id,
                anchor,
                label: comment.author,
                pagePath: comment.pagePath,
                messages: previewThreadMessageCount(comment),
                text: comment.feedback,
                at: comment.timestamp,
                thread: comment.kind === "message",
              },
            ]
          : [];
      })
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
        const reveal = pendingReveal.current;
        pendingReveal.current = null;
        if (reveal) {
          postToFrame(iframeElement, {
            type: PREVIEW_FRAME_MESSAGE.commentReveal,
            ...reveal,
          });
        }
        return;
      }
      const open = pinOpenMessage.safeParse(event.data);
      if (open.success) {
        handleOpen(open.data.id, open.data.rect);
        return;
      }
      const resolve = pinResolveMessage.safeParse(event.data);
      if (resolve.success) {
        handlePinResolve(resolve.data.id);
        return;
      }
      const lost = pinsDetachedMessage.safeParse(event.data);
      if (lost.success) setDetached(new Set(lost.data.ids));
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [iframeElement, pinsJson]);

  const reveal = (comment: PreviewComment, afterLoad: boolean) => {
    const anchor = previewCommentAnchor(comment);
    if (!anchor) return;
    const target = { id: comment.id, anchor };
    if (afterLoad) {
      pendingReveal.current = target;
      return;
    }
    postToFrame(iframeElement, {
      type: PREVIEW_FRAME_MESSAGE.commentReveal,
      ...target,
    });
  };

  return {
    detached,
    focus,
    popover,
    closePopover: () => setPopover(null),
    reveal,
  };
}
