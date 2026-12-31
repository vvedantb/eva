import { z } from "zod";
import { isSystemSentMessage, type ChatUserAttribution } from "./teammateMessages";
import type { ParsedQuestion } from "./questionAnswers";

const questionSchema: z.ZodType<ParsedQuestion> = z.object({
  question: z.string(),
  header: z.string(),
  multiSelect: z.boolean(),
  options: z.array(z.object({ label: z.string(), description: z.string() })),
});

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

/**
 * `fullLog` with the answers the transcript row already shows. The stored log
 * lacks an answer that came as a chat message (`logWithMessageAnswers`). Both
 * logs hold the turn's questions in the same order.
 */
export function logWithRowAnswers(fullLog: string, rowLog: string): string {
  if (!rowLog.includes('"answers"')) return fullLog;
  try {
    const full = questionLogSchema.safeParse(JSON.parse(fullLog));
    const row = questionLogSchema.safeParse(JSON.parse(rowLog));
    if (!full.success || !row.success) return fullLog;
    const rowQuestions = row.data.filter((step) => step.type === "question");
    let next = 0;
    return JSON.stringify(
      full.data.map((step) => {
        if (step.type !== "question") return step;
        const answers = rowQuestions[next++]?.answers;
        return answers && isOpenQuestionStep(step) ? { ...step, answers } : step;
      }),
    );
  } catch {
    return fullLog;
  }
}
