import { isSandboxPausedAlert } from "./sandboxStopReason";
import { isSilentReply } from "./projectUpdates";
import { logWithMessageAnswers } from "./pendingQuestion";
import { isProjectUpdate, type ChatUserAttribution } from "./teammateMessages";

const SANDBOX_LIFECYCLE_ALERTS = new Set(["Sandbox started", "Sandbox stopped", "Sandbox reconnected"]);

/** A sandbox start, stop, reconnect or idle-pause row: never drawn, as it repeats on every VM cycle. */
export function isSandboxLifecycleAlert(message: { isSystemAlert?: boolean; content: string }): boolean {
  return (
    message.isSystemAlert === true &&
    (SANDBOX_LIFECYCLE_ALERTS.has(message.content) ||
      isSandboxPausedAlert(message.content))
  );
}

/**
 * A real user or assistant message, as an agent reads a chat: not a system
 * alert (sandbox start, pause, reconnect, startup warning, error banner).
 */
export function isAgentTranscriptMessage(message: { isSystemAlert?: boolean }): boolean {
  return message.isSystemAlert !== true;
}

/** The last `count` real messages (`isAgentTranscriptMessage`), oldest first. */
export function agentTranscriptTail<M extends { isSystemAlert?: boolean }>(messages: readonly M[], count: number): M[] {
  if (count <= 0) return [];
  return messages.filter(isAgentTranscriptMessage).slice(-count);
}

/** What `chatRowShownAt` reads from a transcript row. */
export type ShownAtRow = {
  _creationTime: number;
  role?: string;
  content?: string;
  isSystemAlert?: boolean;
  finishedAt?: number;
};

/**
 * When a row appeared to the reader, which is its place in the transcript.
 * Eva's reply row is created when her turn starts, but its text appears only
 * when the turn ends: a finished reply counts from `finishedAt`, so a message
 * sent during the turn sits above it. Her open reply (no text, not finished)
 * counts as last: it stays under everything sent while she works, and when it
 * finishes it is still the newest row, so nothing moves. Every other row
 * counts from when it was created.
 */
export function chatRowShownAt(row: ShownAtRow): number {
  if (row.role !== "assistant" || row.isSystemAlert === true) return row._creationTime;
  if (row.finishedAt !== undefined) return row.finishedAt;
  return row.content ? row._creationTime : Number.POSITIVE_INFINITY;
}

function compareShownAt(a: ShownAtRow, b: ShownAtRow): number {
  const at = chatRowShownAt(a);
  const bt = chatRowShownAt(b);
  if (at !== bt) return at < bt ? -1 : 1;
  return a._creationTime - b._creationTime;
}

/**
 * Transcript rows in the order the reader saw them (`chatRowShownAt`); rows
 * come in creation order, as `listByParent` returns them. The same array
 * comes back when no row moves.
 */
export function orderChatRows<M extends ShownAtRow>(rows: M[]): M[] {
  const inOrder = rows.every((row, index) => {
    const previous = rows[index - 1];
    return previous === undefined || compareShownAt(previous, row) <= 0;
  });
  return inOrder ? rows : [...rows].sort(compareShownAt);
}

/**
 * The rows a transcript draws, in the order the reader saw them
 * (`orderChatRows`). Simple view omits every system alert; sandbox
 * start, stop and reconnect rows, "[project-update]" prompts
 * (`isProjectUpdate`: Eva's reply shows as a normal message) and a wake
 * turn's silent reply (`isSilentReply`) are always hidden. The rows stay in Convex: this only affects rendering, the empty
 * state and last-message targeting. The same array comes back when nothing is
 * hidden or moved.
 */
export function visibleChatMessages<
  M extends { isSystemAlert?: boolean; content: string; activityLog?: string } & Pick<ChatUserAttribution, "role" | "systemSender"> & ShownAtRow,
>(messages: M[], hideSystemAlerts: boolean): M[] {
  const hidden = (message: M) =>
    isSandboxLifecycleAlert(message) ||
    isProjectUpdate(message) ||
    isSilentReply(message) ||
    (hideSystemAlerts && message.isSystemAlert === true);
  return withQuestionAnswers(orderChatRows(messages.some(hidden) ? messages.filter((message) => !hidden(message)) : messages));
}

/**
 * Fills in the answer on each Eva question card from the user message that
 * answered it (`logWithMessageAnswers`). The user's message stays its own row.
 * The same array comes back when no card changes.
 */
function withQuestionAnswers<M extends { content: string; activityLog?: string } & Pick<ChatUserAttribution, "role" | "isSystemAlert">>(rows: M[]): M[] {
  let changed = false;
  const next = rows.map((row, index) => {
    if (row.role !== "assistant" || !row.activityLog) return row;
    const later = rows.slice(index + 1).filter((other) => other.role === "user" && other.isSystemAlert !== true).map((other) => other.content);
    const activityLog = logWithMessageAnswers(row.activityLog, later);
    if (activityLog === undefined) return row;
    changed = true;
    return { ...row, activityLog };
  });
  return changed ? next : rows;
}

/**
 * Answered AskUserQuestion prompts, as a read-only record for the transcript.
 * A still-active question is excluded: the composer dock shows it live, so a
 * card for it would be the same prompt twice.
 */
export function collectQuestionSteps<S extends QuestionStepLike>(steps: S[]): S[] {
  return steps.filter(isAnsweredQuestionStep);
}

type QuestionStepLike = { type: string; status: string; questions?: readonly unknown[] };

function isAnsweredQuestionStep(step: QuestionStepLike): boolean {
  return step.type === "question" && step.status === "complete" && step.questions !== undefined && step.questions.length > 0;
}

/** A run of trace steps, then the answered question asked right after it (`null` on the last run). */
export interface QuestionSplitChunk<S> {
  steps: S[];
  question: S | null;
}

/**
 * Cuts a turn's steps at each answered question, so the question record sits
 * where it was asked instead of under the whole trace. Always one chunk or more.
 */
export function splitStepsAtQuestions<S extends QuestionStepLike>(steps: S[]): QuestionSplitChunk<S>[] {
  const chunks: QuestionSplitChunk<S>[] = [];
  let run: S[] = [];
  for (const step of steps) {
    if (isAnsweredQuestionStep(step)) {
      chunks.push({ steps: run, question: step });
      run = [];
    } else {
      run.push(step);
    }
  }
  chunks.push({ steps: run, question: null });
  return chunks;
}
