import { useRef } from "react";
import { useStickToBottomContext } from "use-stick-to-bottom";

/** Scrolls the enclosing conversation to the `[data-message-id]` element once, on mount. */
export function ChatMessageScroll({
  messageId,
  block,
  smooth = false,
}: {
  messageId: string;
  block: ScrollLogicalPosition;
  smooth?: boolean;
}) {
  const { scrollRef, stopScroll } = useStickToBottomContext();
  const scrolledRef = useRef(false);

  const ref = (node: HTMLSpanElement | null) => {
    if (!node || scrolledRef.current) return;
    scrolledRef.current = true;
    stopScroll();
    requestAnimationFrame(() => {
      scrollRef.current
        ?.querySelector<HTMLElement>(
          `[data-message-id="${CSS.escape(messageId)}"]`,
        )
        ?.scrollIntoView({ block, behavior: smooth ? "smooth" : "auto" });
    });
  };

  return <span ref={ref} hidden />;
}
