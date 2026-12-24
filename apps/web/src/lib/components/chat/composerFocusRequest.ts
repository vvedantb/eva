export const COMPOSER_FOCUS_EVENT = "eva:focus-composer";

export function requestComposerFocus(): void {
  requestAnimationFrame(() => {
    window.dispatchEvent(new Event(COMPOSER_FOCUS_EVENT));
  });
}

export const QUESTION_DOCK_SELECTOR = "[data-chat-question-dock]";

export const ASK_REPLY_EVENT = "eva:reply-to-ask";

/** Presses Reply on an ask's card, from outside the chat. */
export function requestAskReply(askId: string): void {
  window.dispatchEvent(new CustomEvent(ASK_REPLY_EVENT, { detail: askId }));
}

export function askReplyRequest(event: Event): string | undefined {
  return event instanceof CustomEvent && typeof event.detail === "string"
    ? event.detail
    : undefined;
}

export const THREAD_COMPOSER_SELECTOR = "[data-thread-composer]";
