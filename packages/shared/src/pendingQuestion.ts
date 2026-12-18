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

/**
 * The inverse of `formatQuestionAnswers`: each question's answer read out of
 * the chat message the person sent. `null` when the message answers none of
 * the questions.
 */
export function parseQuestionAnswers(
  content: string,
  questions: ReadonlyArray<{ question: string }>,
): Record<string, string> | null {
  const prefixes = questions.map((question) => `Q: ${question.question}\nA: `);
  const starts = prefixes.map((prefix) => content.indexOf(prefix));
  const answers: Record<string, string> = {};
  questions.forEach((question, index) => {
    const start = starts[index];
    const prefix = prefixes[index];
    if (start === undefined || prefix === undefined || start < 0) return;
    const bodyStart = start + prefix.length;
    const nextStart = Math.min(
      ...starts.filter((other) => other >= bodyStart),
      content.length,
    );
    answers[question.question] = content.slice(bodyStart, nextStart).trim();
  });
  return Object.keys(answers).length > 0 ? answers : null;
}

const questionLogSchema = z.array(
  z.looseObject({
    type: z.string(),
    questions: z.array(z.object({ question: z.string() }).loose()).optional().catch(undefined),
    answers: z.record(z.string(), z.string()).optional().catch(undefined),
  }),
);

/**
 * `activityLog` with the person's answer added to each question step that has
 * none, read from the first later user message that answers it. A coordinator
 * chat's pinned question is answered as a chat message, so the step never
 * records it. `undefined`: nothing to add.
 */
export function logWithMessageAnswers(
  activityLog: string | undefined,
  laterUserMessages: readonly string[],
): string | undefined {
  if (!activityLog || !activityLog.includes('"question"')) return undefined;
  let steps: z.infer<typeof questionLogSchema>;
  try {
    const parsed = questionLogSchema.safeParse(JSON.parse(activityLog));
    if (!parsed.success) return undefined;
    steps = parsed.data;
  } catch {
    return undefined;
  }
  let changed = false;
  const next = steps.map((step) => {
    if (step.type !== "question" || !step.questions?.length || !isOpenQuestionStep(step)) return step;
    for (const content of laterUserMessages) {
      const answers = parseQuestionAnswers(content, step.questions);
      if (answers) {
        changed = true;
        return { ...step, answers };
      }
    }
    return step;
  });
  return changed ? JSON.stringify(next) : undefined;
}
