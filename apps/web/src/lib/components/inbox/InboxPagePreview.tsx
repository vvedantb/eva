import { useEffect, useRef, useState, type RefObject } from "react";
import { Spinner } from "@vvedantb/ui";
import type { InboxRow } from "@eva/shared/inbox";
import {
  EMBED_CHAT_ONLY_NAME,
  embedAskReply,
  embedFocus,
  embedNavigate,
  embedReadyMessage,
} from "@/lib/embed/embedded";

/** Presses Reply for the row in the previewed page, or moves to its question. */
export function answerInInboxFrame(
  frame: HTMLIFrameElement | null,
  row: InboxRow,
): void {
  const window_ = frame?.contentWindow;
  if (!frame || !window_) return;
  const message =
    row.action === "answer"
      ? embedFocus("question")
      : row.threadRootId !== undefined
        ? embedFocus("thread")
        : row.dismissId !== undefined
          ? embedAskReply(row.dismissId)
          : undefined;
  if (!message) return;
  frame.focus();
  window_.postMessage(message, window.location.origin);
}

export function InboxPagePreview({
  href,
  chatOnly,
  frameRef,
}: {
  href: string;
  chatOnly: boolean;
  frameRef: RefObject<HTMLIFrameElement | null>;
}) {
  const readyRef = useRef(false);
  const [booted, setBooted] = useState(false);
  const [initial] = useState({ href, chatOnly });

  /* eslint-disable no-effect/no-event-handler, no-effect/no-adjust-state-on-prop-change */
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    if (readyRef.current && frame.contentWindow) {
      frame.contentWindow.postMessage(
        embedNavigate(href, chatOnly),
        window.location.origin,
      );
      return;
    }
    if (frame.getAttribute("src") !== href) {
      setBooted(false);
      frame.setAttribute("name", chatOnly ? EMBED_CHAT_ONLY_NAME : "");
      frame.setAttribute("src", href);
    }
  }, [href, chatOnly, frameRef]);
  /* eslint-enable no-effect/no-event-handler, no-effect/no-adjust-state-on-prop-change */

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.source !== frameRef.current?.contentWindow) return;
      if (embedReadyMessage.safeParse(event.data).success) {
        readyRef.current = true;
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [frameRef]);

  return (
    <div className="relative min-h-0 flex-1">
      {!booted ? (
        <div className="absolute inset-0 flex items-center justify-center">
          <Spinner size="lg" />
        </div>
      ) : null}
      <iframe
        ref={frameRef}
        src={initial.href}
        name={initial.chatOnly ? EMBED_CHAT_ONLY_NAME : undefined}
        onLoad={() => setBooted(true)}
        title="Inbox page preview"
        className="absolute inset-0 size-full border-0 bg-background"
      />
    </div>
  );
}
