import { useRef } from "react";
import { useQueryState } from "nuqs";
import { useStickToBottomContext } from "use-stick-to-bottom";
import { toast } from "@vvedantb/ui";
import { MESSAGE_LINK_PARAM, messageLinkHref } from "@eva/shared/messageLink";
import { messageLinkParser } from "@/lib/search-params";

export function messageLinkUrl(messageId: string): string {
  return messageLinkHref(window.location.href, messageId);
}

export function copyMessageLink(messageId: string) {
  void navigator.clipboard
    .writeText(messageLinkUrl(messageId))
    .then(() => toast.success("Link copied"));
}

export function useLinkedMessageId(): string | null {
  const [messageId] = useQueryState(MESSAGE_LINK_PARAM, messageLinkParser);
  return messageId;
}

export function useShowMessage(): (messageId: string) => void {
  const [, setMessageId] = useQueryState(MESSAGE_LINK_PARAM, messageLinkParser);
  return (messageId) => {
    void setMessageId(messageId);
  };
}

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
