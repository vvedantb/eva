import { z } from "zod";
import { isSystemSentMessage, type ChatUserAttribution } from "./teammateMessages";

const questionSchema = z.object({
  question: z.string(),
  header: z.string(),
  multiSelect: z.boolean(),
  options: z.array(z.object({ label: z.string(), description: z.string() })),
});

export type ParsedQuestion = z.infer<typeof questionSchema>;

const pendingQuestionSchema = z.object({
  questions: z.array(questionSchema.nullable().catch(null)),
});

export function parsePendingQuestion(
  raw: string | undefined | null,
): ParsedQuestion[] | null {
  if (!raw) return null;
  try {
    const parsed = pendingQuestionSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;
    const questions = parsed.data.questions.flatMap((q) => (q ? [q] : []));
    return questions.length > 0 ? questions : null;
  } catch {
    return null;
  }
}

export function findQuestionAnchorId<
  TId extends string,
  TRow extends ChatUserAttribution & { _id: TId; _creationTime: number },
>(rows: readonly TRow[], askedAt: number): TId | undefined {
  const before = rows.filter((row) => row._creationTime <= askedAt);
  for (let index = before.length - 1; index >= 0; index -= 1) {
    const row = before[index];
    if (!row || row.isSystemAlert === true || isSystemSentMessage(row)) continue;
    if (row.role === "assistant") return row._id;
    break;
  }
  return before.at(-1)?._id;
}

export function buildStructuredAnswer(
  questions: ReadonlyArray<ParsedQuestion>,
  answerFor: (question: ParsedQuestion, index: number) => readonly string[],
): Record<string, string> {
  const result: Record<string, string> = {};
  questions.forEach((question, index) => {
    const selected = answerFor(question, index);
    result[question.question] = question.multiSelect
      ? selected.join(", ")
      : (selected[0] ?? "");
  });
  return result;
}

export function formatQuestionAnswers(
  questions: ReadonlyArray<ParsedQuestion>,
  answers: Readonly<Record<string, string>>,
): string {
  return questions
    .map((question) => `Q: ${question.question}\nA: ${answers[question.question] ?? ""}`)
    .join("\n\n");
}

export function isOpenQuestionStep(step: { answers?: Readonly<Record<string, string>> | undefined }): boolean {
  return !Object.values(step.answers ?? {}).some((answer) => answer.trim().length > 0);
}
