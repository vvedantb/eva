import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  EMBED_READY_MESSAGE,
  embedAskReplyMessage,
  embedFocusMessage,
  embedNavigateMessage,
  setEmbedChatOnly,
} from "@/lib/embed/embedded";
import {
  QUESTION_DOCK_SELECTOR,
  requestAskReply,
  requestComposerFocus,
  THREAD_COMPOSER_SELECTOR,
} from "@/lib/components/chat/composerFocusRequest";
import { hrefToNavigateOptions } from "@/lib/utils/repoUrl";

export function EmbedNavigationBridge() {
  const navigate = useNavigate();

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.source !== window.parent) return;
      const focus = embedFocusMessage.safeParse(event.data);
      if (focus.success) {
        if (focus.data.target === "composer") requestComposerFocus();
        else focusFirst(FOCUS_SELECTORS[focus.data.target]);
        return;
      }
      const askReply = embedAskReplyMessage.safeParse(event.data);
      if (askReply.success) {
        requestAskReply(askReply.data.askId);
        return;
      }
      const parsed = embedNavigateMessage.safeParse(event.data);
      if (!parsed.success) return;
      setEmbedChatOnly(parsed.data.chatOnly);
      void navigate(hrefToNavigateOptions(parsed.data.href));
    };
    window.addEventListener("message", onMessage);
    window.parent.postMessage(EMBED_READY_MESSAGE, window.location.origin);
    return () => window.removeEventListener("message", onMessage);
  }, [navigate]);

  return null;
}

const FOCUS_SELECTORS = {
  question: `${QUESTION_DOCK_SELECTOR} button`,
  thread: `${THREAD_COMPOSER_SELECTOR} [contenteditable="true"]`,
};

function focusFirst(selector: string): void {
  const first = document.querySelector(selector);
  if (!(first instanceof HTMLElement)) return;
  first.scrollIntoView({ block: "nearest" });
  first.focus();
}
