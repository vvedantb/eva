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

/**
 * The shown row a coordinator's open question (`pendingQuestions.getPinned`)
 * renders under. The pin stores only `askedAt`, so this walks back from it:
 * the newest Eva reply created at or before `askedAt` (the turn that asked),
 * unless a person wrote after that reply — then the newest row before
 * `askedAt`, so the card never sits above a message sent before it was asked.
 * `undefined`: no shown row is that old (an older page, or outside the
 * rendered window); the caller shows the card after the last row.
 */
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

/**
 * The answer `pendingQuestions.answer` expects: question text → selected
 * label, or the free-text "Other" reply. Multi-select joins labels with ", ",
 * the shape AskUserQuestion reads from `updatedInput.answers`.
 */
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

/**
 * A question the agent saved on its reply (not a blocking one), answered as a
 * chat message, as the web dock sends it: `Q: <question>` and `A: <answer>`
 * per question, in order, a blank line apart. `answers` is
 * `buildStructuredAnswer`'s shape.
 */
export function formatQuestionAnswers(
  questions: ReadonlyArray<ParsedQuestion>,
  answers: Readonly<Record<string, string>>,
): string {
  return questions
    .map((question) => `Q: ${question.question}\nA: ${answers[question.question] ?? ""}`)
    .join("\n\n");
}

/**
 * A question step the user has not answered yet: no non-empty answer is
 * recorded. While the live dock or pinned card holds the same prompt, the
 * transcript hides it, so one open question shows once. After the answer
 * lands, the step carries `answers` and the record shows it.
 */
export function isOpenQuestionStep(step: { answers?: Readonly<Record<string, string>> | undefined }): boolean {
  return !Object.values(step.answers ?? {}).some((answer) => answer.trim().length > 0);
}
