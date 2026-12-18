import { tokenizedToEditable } from "./mentionText";

export const ECHO_HISTORY_LIMIT = 64;

export const DRAFT_SAVE_DELAY_MS = 300;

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
