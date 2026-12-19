import { z } from "zod";

export const PRD_UPLOAD_EXTENSIONS: readonly string[] = [".md", ".txt"];

export function prdTitleFromFileName(fileName: string): string {
  return fileName.replace(/\.[^/.]+$/, "") || "Untitled";
}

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

export function currentDocInterviewQuestion(messages: readonly InterviewMessage[]): DocInterviewQuestion | null {
  const last = [...messages].reverse().find((message) => message.role === "assistant");
  if (!last) return null;
  const reply = parseDocInterviewReply(last.content);
  return reply.kind === "question" ? reply.question : null;
}
