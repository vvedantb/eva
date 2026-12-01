import { z } from "zod";

/** The PRD files a new document can be read from (the web upload's `accept`). */
export const PRD_UPLOAD_EXTENSIONS: readonly string[] = [".md", ".txt"];

/** An uploaded PRD's title from its file name, without the extension; "Untitled" when nothing is left. */
export function prdTitleFromFileName(fileName: string): string {
  return fileName.replace(/\.[^/.]+$/, "") || "Untitled";
}

/** A pasted PRD's title: its first non-empty line without heading marks, at most 80 characters, else "Uploaded PRD". */
export function prdTitleFromContent(content: string): string {
  const firstLine = content
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstLine) return "Uploaded PRD";
  return firstLine.replace(/^#+\s*/, "").slice(0, 80) || "Uploaded PRD";
}

const interviewQuestionSchema = z.object({
  question: z.string(),
  options: z.array(z.object({ label: z.string(), description: z.string() })),
});

export type DocInterviewQuestion = z.infer<typeof interviewQuestionSchema>;

/**
 * One saved interview message's assistant content, as the doc interview reads it:
 * a multiple-choice `question`, `generated` (description and requirements were
 * written), `ready` (enough answers: generate now), an `error`, or plain `text`.
 */
export type DocInterviewReply =
  | { kind: "question"; question: DocInterviewQuestion }
  | { kind: "generated" }
  | { kind: "ready" }
  | { kind: "error" }
  | { kind: "text"; text: string };

const replySchema = z.object({
  question: z.string().optional(),
  description: z.json().optional(),
  requirements: z.json().optional(),
  ready: z.boolean().optional(),
  error: z.json().optional(),
});

function parseJson(content: string): z.infer<typeof replySchema> | null {
  try {
    const parsed = replySchema.safeParse(JSON.parse(content));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Reads an assistant interview message (`docs.interviewHistory`), as the web `DocInterviewDialog`. */
export function parseDocInterviewReply(content: string): DocInterviewReply {
  const parsed = parseJson(content);
  if (parsed === null) return { kind: "text", text: content };
  if (parsed.description && parsed.requirements) return { kind: "generated" };
  if (parsed.question) {
    const question = interviewQuestionSchema.safeParse(JSON.parse(content));
    return question.success ? { kind: "question", question: question.data } : { kind: "text", text: parsed.question };
  }
  if (parsed.ready === true) return { kind: "ready" };
  if (parsed.error) return { kind: "error" };
  return { kind: "text", text: content };
}

type InterviewMessage = { role: "user" | "assistant"; content: string };

/** The answers so far: each assistant question followed by the user's reply, as `docInterviewWorkflow` expects. */
export function docInterviewAnswers(messages: readonly InterviewMessage[]): { question: string; answer: string }[] {
  const answers: { question: string; answer: string }[] = [];
  for (let index = 0; index < messages.length - 1; index++) {
    const message = messages[index];
    const next = messages[index + 1];
    if (message?.role !== "assistant" || next?.role !== "user") continue;
    const parsed = parseJson(message.content);
    if (parsed?.question) answers.push({ question: parsed.question, answer: next.content });
  }
  return answers;
}

/** The question waiting for an answer: the last assistant message, when it is a well-formed question. */
export function currentDocInterviewQuestion(messages: readonly InterviewMessage[]): DocInterviewQuestion | null {
  const last = [...messages].reverse().find((message) => message.role === "assistant");
  if (!last) return null;
  const reply = parseDocInterviewReply(last.content);
  return reply.kind === "question" ? reply.question : null;
}
