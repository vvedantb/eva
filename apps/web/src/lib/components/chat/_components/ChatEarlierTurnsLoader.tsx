import { useStickToBottomContext } from "use-stick-to-bottom";

/**
 * Not CSS scroll anchoring: WebKit has none, and Chromium skipped
 * it here in testing (the row moved ~16k px per batch). The transcript turns
 * it off (`overflow-anchor: none` in ChatBody) so no browser corrects twice.
 */
export interface TranscriptScrollAnchor {
  messageId: string;
  contentTop: number;
}

const restoredAnchors = new WeakSet<TranscriptScrollAnchor>();

const PRELOAD_MARGIN_PX = 1200;

function rowElement(viewport: HTMLElement, messageId: string) {
  return viewport.querySelector<HTMLElement>(
    `[data-message-id="${CSS.escape(messageId)}"]`,
  );
}

function contentTop(viewport: HTMLElement, row: HTMLElement): number {
  return (
    row.getBoundingClientRect().top -
    viewport.getBoundingClientRect().top +
    viewport.scrollTop
  );
}

function captureAnchor(
  viewport: HTMLElement,
): TranscriptScrollAnchor | undefined {
  const first = viewport.querySelector<HTMLElement>("[data-message-id]");
  const messageId = first?.dataset.messageId;
  if (!first || !messageId) return undefined;
  return { messageId, contentTop: contentTop(viewport, first) };
}

export function ChatEarlierTurnsLoader({
  anchor,
  onReach,
}: {
  anchor: TranscriptScrollAnchor | undefined;
  onReach: ((anchor: TranscriptScrollAnchor | undefined) => void) | undefined;
}) {
  const { scrollRef, state } = useStickToBottomContext();

  const observe = (node: HTMLDivElement | null) => {
    const viewport = scrollRef.current;
    if (!node || !viewport) return;

    if (anchor && !restoredAnchors.has(anchor)) {
      restoredAnchors.add(anchor);
      const row = rowElement(viewport, anchor.messageId);
      if (row) viewport.scrollTop += contentTop(viewport, row) - anchor.contentTop;
    }

    if (!onReach) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const reached = entries.some(
          (entry) =>
            entry.isIntersecting && (entry.rootBounds?.height ?? 0) > 0,
        );
        if (!reached) return;
        const canScroll =
          viewport.scrollHeight - viewport.clientHeight > PRELOAD_MARGIN_PX;
        if (canScroll && !state.escapedFromLock) return;
        observer.disconnect();
        onReach(captureAnchor(viewport));
      },
      {
        root: viewport,
        rootMargin: `${PRELOAD_MARGIN_PX}px 0px 0px 0px`,
      },
    );
    observer.observe(node);
    return () => observer.disconnect();
  };

  return <div ref={observe} aria-hidden="true" className="-mb-3 h-0 shrink-0" />;
}
