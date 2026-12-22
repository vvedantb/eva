import { useQueryState } from "nuqs";
import { copyLink } from "@/lib/utils/copyLink";
import { MESSAGE_LINK_PARAM, messageLinkHref } from "@eva/shared/messageLink";
import { messageLinkParser } from "@/lib/search-params";

export function messageLinkUrl(messageId: string): string {
  return messageLinkHref(window.location.href, messageId);
}

export function copyMessageLink(messageId: string) {
  copyLink(messageLinkUrl(messageId));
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
