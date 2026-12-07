import type { FeedbackSentiment } from "./chatFeedback";
import { DIFF_TURN_LABEL, restoreTurnLabel } from "./turnCheckpoint";

/**
 * A chat message's menu (web right-click, phone press and hold): the thumbs
 * first, then these actions in this order. Each app shows only the ones that
 * apply (`copy-markdown` is web only, `select` and `retry` phone only).
 */
export const MESSAGE_MENU_ACTIONS = [
  "reply",
  "copy",
  "copy-markdown",
  "select",
  "copy-link",
  "fork",
  "retry",
  "turn-diff",
  "turn-restore",
] as const;

export type MessageMenuActionKey = (typeof MESSAGE_MENU_ACTIONS)[number];

const LABELS: Record<Exclude<MessageMenuActionKey, "turn-restore">, string> = {
  reply: "Reply in thread",
  copy: "Copy message",
  "copy-markdown": "Copy as markdown",
  select: "Select text",
  "copy-link": "Copy link",
  fork: "Fork from here",
  retry: "Retry",
  "turn-diff": DIFF_TURN_LABEL,
};

export function messageMenuLabel(key: MessageMenuActionKey, sandboxRunning = true): string {
  return key === "turn-restore" ? restoreTurnLabel(sandboxRunning) : LABELS[key];
}

/** The actions in menu order, whatever order they were built in. */
export function sortMessageMenuActions<T extends { key: MessageMenuActionKey }>(actions: readonly T[]): T[] {
  return [...actions].sort((a, b) => MESSAGE_MENU_ACTIONS.indexOf(a.key) - MESSAGE_MENU_ACTIONS.indexOf(b.key));
}

/** The two thumbs on a finished reply, in menu order. */
export const MESSAGE_RATINGS: ReadonlyArray<{ sentiment: FeedbackSentiment; label: string }> = [
  { sentiment: "positive", label: "Good reply" },
  { sentiment: "negative", label: "Bad reply" },
];
