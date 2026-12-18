/**
 * Jev reply triage (prototype, per project, off by default). In a group
 * project chat a message without `@Eva` stays quiet; with triage on, Jev
 * reads the last messages and decides: `reply` wakes Eva, `offer` shows the
 * "Ask Eva" chip under the message, `ignore` keeps it quiet.
 */

export const ASK_EVA_LABEL = "Ask Eva";

/** The project field row that turns triage on (web fields column and phone overview). */
export const REPLY_TRIAGE_LABELS = {
  field: "Eva answers",
  off: "@Eva only",
  on: "Jev decides",
} as const;

export type ReplyTriageSetting = keyof Omit<typeof REPLY_TRIAGE_LABELS, "field">;

export const REPLY_TRIAGE_SETTINGS: readonly ReplyTriageSetting[] = ["off", "on"];

/** Whether a message shows the "Ask Eva" chip: Jev offered it and nobody has tapped it yet. */
export function offersAskEva(message: {
  role: string;
  replyTriage?: { state: string };
}): boolean {
  return message.role === "user" && message.replyTriage?.state === "offer";
}
