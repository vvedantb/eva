import {
  currentDocInterviewQuestion,
  parseDocInterviewReply,
  type DocInterviewQuestion,
} from "./docAuthoring";

type InterviewMessage = { role: "user" | "assistant"; content: string };
type DocInterviewStep = "ask" | "generate";

/**
 * What this client asked of the server. It counts only until the history grows
 * past `through` messages; from then on the history itself is the state.
 */
export type DocInterviewRequest =
  | { status: "none" }
  | { status: "pending"; through: number }
  | { status: "failed"; through: number; step: DocInterviewStep };

export type DocInterviewRequestEvent =
  | { type: "sent"; through: number }
  | { type: "failed"; through: number; step: DocInterviewStep }
  | { type: "reset" };

export const NO_DOC_INTERVIEW_REQUEST: DocInterviewRequest = { status: "none" };

export function reduceDocInterviewRequest(
  _state: DocInterviewRequest,
  event: DocInterviewRequestEvent,
): DocInterviewRequest {
  switch (event.type) {
    case "sent":
      return { status: "pending", through: event.through };
    case "failed":
      return { status: "failed", through: event.through, step: event.step };
    case "reset":
      return NO_DOC_INTERVIEW_REQUEST;
  }
}

export type DocInterviewPhase =
  | { kind: "empty" }
  | { kind: "working" }
  | { kind: "question"; question: DocInterviewQuestion }
  | { kind: "ready" }
  | { kind: "generated" }
  | { kind: "failed"; step: DocInterviewStep };

function stepToRetry(messages: readonly InterviewMessage[]): DocInterviewStep {
  for (const message of [...messages].reverse()) {
    if (message.role === "user") return "ask";
    const { kind } = parseDocInterviewReply(message.content);
    if (kind === "ready") return "generate";
    if (kind !== "error") return "ask";
  }
  return "ask";
}

export function docInterviewPhase(
  messages: readonly InterviewMessage[],
  request: DocInterviewRequest,
  agentRunning: boolean,
): DocInterviewPhase {
  if (request.status !== "none" && messages.length <= request.through) {
    return request.status === "pending"
      ? { kind: "working" }
      : { kind: "failed", step: request.step };
  }
  const last = messages[messages.length - 1];
  if (last === undefined) return agentRunning ? { kind: "working" } : { kind: "empty" };
  if (last.role === "user") {
    return agentRunning ? { kind: "working" } : { kind: "failed", step: "ask" };
  }
  if (!last.content) return { kind: "working" };
  const reply = parseDocInterviewReply(last.content);
  switch (reply.kind) {
    case "question": {
      const question = currentDocInterviewQuestion(messages);
      return question === null
        ? { kind: "failed", step: "ask" }
        : { kind: "question", question };
    }
    case "ready":
      return agentRunning ? { kind: "working" } : { kind: "ready" };
    case "generated":
      return { kind: "generated" };
    case "error":
    case "text":
      return { kind: "failed", step: stepToRetry(messages) };
  }
}
