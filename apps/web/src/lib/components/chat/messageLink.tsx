import { useRef } from "react";
import { useQueryState } from "nuqs";
import { useStickToBottomContext } from "use-stick-to-bottom";
import { toast } from "@vvedantb/ui";
import { MESSAGE_LINK_PARAM, messageLinkHref } from "@eva/shared/messageLink";
import { messageLinkParser } from "@/lib/search-params";

/**
 * The current page URL aimed at one message. The rest of the URL stays
 * (the task in a project path, `?subagent=…`), so the link opens the same
 * chat it came from.
 */
export function messageLinkUrl(messageId: string): string {
  return messageLinkHref(window.location.href, messageId);
}

export function copyMessageLink(messageId: string) {
  void navigator.clipboard
    .writeText(messageLinkUrl(messageId))
    .then(() => toast.success("Link copied"));
}

/** The message id a shared link points at, or `null` for a plain visit. */
export function useLinkedMessageId(): string | null {
  const [messageId] = useQueryState(MESSAGE_LINK_PARAM, messageLinkParser);
  return messageId;
}

/**
 * Shows one message of the open chat as a shared link does (`?message=`):
 * older history loads, the row scrolls into view and flashes.
 */
export function useShowMessage(): (messageId: string) => void {
  const [, setMessageId] = useQueryState(MESSAGE_LINK_PARAM, messageLinkParser);
  return (messageId) => {
    void setMessageId(messageId);
  };
}

/**
 * Scrolls one message into view once its row is in the DOM: a shared link
 * (`?message=`, centred) or a jump-rail tick (`start`, smooth). Mount it
 * inside `<Conversation>`, keyed by the message id, after the row renders.
 *
 * A ref callback, not an effect: this node mounts in the same commit as the
 * rows, so its attach is the "the row exists now" signal. `stopScroll` comes
 * first, or stick-to-bottom pulls the chat back down to the end; a jump that
 * waited on older history may find the chat locked to the bottom again.
 */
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
