export const COMPOSER_FOCUS_EVENT = "eva:focus-composer";

export function requestComposerFocus(): void {
  requestAnimationFrame(() => {
    window.dispatchEvent(new Event(COMPOSER_FOCUS_EVENT));
  });
}

export const QUESTION_DOCK_SELECTOR = "[data-chat-question-dock]";
