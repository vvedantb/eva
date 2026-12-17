import { tokenizedToEditable } from "./mentionText";

/**
 * How many of this client's own saves to remember for the echo guard. The
 * subscription replays every server transition, so a burst of keystrokes can
 * still be arriving after the user has cleared the editor; anything in this
 * window is recognised as our own write rather than an external seed.
 */
export const ECHO_HISTORY_LIMIT = 64;

/** A composer saves its draft this long after the last edit, so typing sends one write, not one per key. */
export const DRAFT_SAVE_DELAY_MS = 300;

/**
 * Appends a tokenized content this client just put on the wire, dropping the
 * oldest entries so the echo window stays bounded. Newest last.
 */
export function rememberOwnSave(
  history: readonly string[],
  tokenized: string,
): string[] {
  return [...history.slice(-(ECHO_HISTORY_LIMIT - 1)), tokenized];
}

type DraftPullSkipReason =
  | "loading"
  | "cleared"
  | "echo"
  | "unchanged"
  | "not-additive";

export type DraftPullDecision =
  | { apply: false; reason: DraftPullSkipReason }
  | {
      apply: true;
      displayText: string;
      tokenMap: Map<string, string>;
    };

/**
 * Decides whether a `drafts` row arriving over the subscription should be
 * pushed into the mounted composer.
 *
 * Writes from outside the composer (the web `useSeedChatDraft`, used by the
 * Approve plan action and the design-variation picker, or the same draft typed
 * on another device) must appear live rather than only after a remount. Everything else must be ignored: the
 * editor's own saves echo back through the same subscription, and the row may
 * lag the user's latest keystroke, so applying it blindly would delete
 * characters mid-typing.
 *
 * The additive rule is what makes that safe: a write is taken only when the
 * editor is empty or when it is the editor's own text with something appended,
 * which is exactly the shape `useSeedChatDraft` writes.
 */
export function decideDraftPull(args: {
  remoteContent: string | null | undefined;
  editorValue: string;
  ownSaves: readonly string[];
}): DraftPullDecision {
  const { remoteContent, editorValue, ownSaves } = args;
  if (remoteContent === undefined) return { apply: false, reason: "loading" };
  if (remoteContent === null || remoteContent.length === 0) {
    return { apply: false, reason: "cleared" };
  }
  if (ownSaves.includes(remoteContent)) {
    return { apply: false, reason: "echo" };
  }

  const { displayText, tokenMap } = tokenizedToEditable(remoteContent);
  if (displayText === editorValue) return { apply: false, reason: "unchanged" };
  if (editorValue.trim().length !== 0 && !displayText.startsWith(editorValue)) {
    return { apply: false, reason: "not-additive" };
  }

  return { apply: true, displayText, tokenMap };
}
