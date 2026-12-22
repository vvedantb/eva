import { expect, test } from "bun:test";
import {
  docInterviewPhase,
  NO_DOC_INTERVIEW_REQUEST,
  reduceDocInterviewRequest,
} from "./docInterview";

const none = NO_DOC_INTERVIEW_REQUEST;
const question = {
  role: "assistant" as const,
  content: JSON.stringify({ question: "Who is it for?", options: [] }),
};
const answer = { role: "user" as const, content: "Nurses" };
const ready = { role: "assistant" as const, content: JSON.stringify({ ready: true }) };
const error = { role: "assistant" as const, content: JSON.stringify({ error: true }) };

test("an answer whose next question never started offers a retry", () => {
  const messages = [question, answer];
  const sent = reduceDocInterviewRequest(none, { type: "sent", through: 2 });
  expect(docInterviewPhase([question], sent, false).kind).toBe("working");
  expect(docInterviewPhase(messages, sent, false).kind).toBe("working");
  const failed = reduceDocInterviewRequest(sent, { type: "failed", through: 2, step: "ask" });
  expect(docInterviewPhase(messages, failed, false)).toEqual({ kind: "failed", step: "ask" });
  expect(docInterviewPhase(messages, none, false)).toEqual({ kind: "failed", step: "ask" });
  expect(docInterviewPhase(messages, none, true).kind).toBe("working");
});

test("the server's reply ends the request without a client event", () => {
  const sent = reduceDocInterviewRequest(none, { type: "sent", through: 2 });
  expect(docInterviewPhase([question, answer, question], sent, false).kind).toBe("question");
});

test("a cleared interview is empty again, even when its first question was asked here", () => {
  const sent = reduceDocInterviewRequest(none, { type: "sent", through: 0 });
  expect(docInterviewPhase([], sent, false).kind).toBe("working");
  expect(docInterviewPhase([], reduceDocInterviewRequest(sent, { type: "reset" }), false).kind).toBe("empty");
});

test("a failed run retries the step that failed", () => {
  expect(docInterviewPhase([question, answer, error], none, false)).toEqual({ kind: "failed", step: "ask" });
  expect(docInterviewPhase([question, answer, ready, error, error], none, false)).toEqual({
    kind: "failed",
    step: "generate",
  });
});
