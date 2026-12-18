import { isSandboxPausedAlert } from "./sandboxStopReason";

const SANDBOX_LIFECYCLE_ALERTS = new Set(["Sandbox started", "Sandbox stopped", "Sandbox reconnected"]);

export function isSandboxLifecycleAlert(message: { isSystemAlert?: boolean; content: string }): boolean {
  return (
    message.isSystemAlert === true &&
    (SANDBOX_LIFECYCLE_ALERTS.has(message.content) ||
      isSandboxPausedAlert(message.content))
  );
}

export function isAgentTranscriptMessage(message: { isSystemAlert?: boolean }): boolean {
  return message.isSystemAlert !== true;
}

export function agentTranscriptTail<M extends { isSystemAlert?: boolean }>(messages: readonly M[], count: number): M[] {
  if (count <= 0) return [];
  return messages.filter(isAgentTranscriptMessage).slice(-count);
}

export function visibleChatMessages<M extends { isSystemAlert?: boolean; content: string }>(
  messages: M[],
  hideSystemAlerts: boolean,
): M[] {
  const hidden = (message: M) => isSandboxLifecycleAlert(message) || (hideSystemAlerts && message.isSystemAlert === true);
  if (!messages.some(hidden)) return messages;
  return messages.filter((message) => !hidden(message));
}

export function collectQuestionSteps<S extends QuestionStepLike>(steps: S[]): S[] {
  return steps.filter(isAnsweredQuestionStep);
}

type QuestionStepLike = { type: string; status: string; questions?: readonly unknown[] };

function isAnsweredQuestionStep(step: QuestionStepLike): boolean {
  return step.type === "question" && step.status === "complete" && step.questions !== undefined && step.questions.length > 0;
}

export interface QuestionSplitChunk<S> {
  steps: S[];
  question: S | null;
}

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
