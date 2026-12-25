import { EVA_MENTION_ID } from "./chatMessageRoute";
import { tokenizedToDisplayText } from "./mentionText";
import { parseAnnotationDisplay } from "./previewAnnotationDisplay";

const THREAD_PREVIEW_WORDS = 6;
const THREAD_CARD_WORDS = 60;

export function messageTextPreview(content: string, maxWords: number): string {
  const words = tokenizedToDisplayText(content)
    .replace(/^[\s#>*-]+/gm, "")
    .replace(/[*`]/g, "")
    .split(/\s+/)
    .filter((word) => word.length > 0);
  const shown = words.slice(0, maxWords).join(" ");
  return words.length > maxWords ? `${shown}…` : shown;
}

export function threadRootPreview(content: string): string {
  return messageTextPreview(content, THREAD_PREVIEW_WORDS);
}

/** A thread root's own words: a preview comment's feedback, without its element context. */
export function threadRootContent(content: string): string {
  return parseAnnotationDisplay(content)?.feedback ?? content;
}

export function threadCardText(content: string): string {
  return messageTextPreview(threadRootContent(content), THREAD_CARD_WORDS);
}

export function threadTurnStatusText(hasQuestion: boolean): string {
  return hasQuestion ? "Eva has a question in a thread on" : "Eva is replying in a thread on";
}

export type ThreadLatestAnswer =
  | { status: "working" | "question" | "stopped" | "failed" }
  | { status: "done"; excerpt: string };

/** The line beside a preview comment's replies in the chat: Eva's newest answer, or what she is doing. */
export function threadLatestAnswerText(answer: ThreadLatestAnswer): string {
  switch (answer.status) {
    case "working":
      return "Working…";
    case "question":
      return "Eva has a question";
    case "stopped":
    case "failed":
      return "Eva stopped before finishing";
    case "done":
      return answer.excerpt;
  }
}

export function threadAnswerContent(answer: string): string {
  return `@[Eva](${EVA_MENTION_ID}) ${answer}`;
}
