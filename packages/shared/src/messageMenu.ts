import type { FeedbackSentiment } from "./chatFeedback";
import { DIFF_TURN_LABEL, restoreTurnLabel } from "./turnCheckpoint";

export const MESSAGE_MENU_ACTIONS = [
  "quote-reply",
  "reply",
  "copy",
  "copy-markdown",
  "select",
  "copy-link",
  "fork",
  "retry",
  "turn-diff",
  "turn-restore",
  "delete",
] as const;

export const MESSAGE_MENU_BUTTON_LABEL = "Message actions";

export type MessageMenuActionKey = (typeof MESSAGE_MENU_ACTIONS)[number];

const LABELS: Record<Exclude<MessageMenuActionKey, "turn-restore">, string> = {
  "quote-reply": "Reply",
  reply: "Reply in thread",
  copy: "Copy message",
  "copy-markdown": "Copy as markdown",
  select: "Select text",
  "copy-link": "Copy link",
  fork: "Fork from here",
  retry: "Retry",
  delete: "Delete",
  "turn-diff": DIFF_TURN_LABEL,
};

export function messageMenuLabel(key: MessageMenuActionKey, sandboxRunning = true): string {
  return key === "turn-restore" ? restoreTurnLabel(sandboxRunning) : LABELS[key];
}

export function sortMessageMenuActions<T extends { key: MessageMenuActionKey }>(actions: readonly T[]): T[] {
  return [...actions].sort((a, b) => MESSAGE_MENU_ACTIONS.indexOf(a.key) - MESSAGE_MENU_ACTIONS.indexOf(b.key));
}

export const MESSAGE_RATINGS: ReadonlyArray<{ sentiment: FeedbackSentiment; label: string }> = [
  { sentiment: "positive", label: "Good reply" },
  { sentiment: "negative", label: "Bad reply" },
];
