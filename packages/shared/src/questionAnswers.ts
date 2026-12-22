/** A question Eva asks with choices; the payload is parsed in `pendingQuestion`, which keeps zod out of this module. */
export type ParsedQuestion = {
  question: string;
  header: string;
  multiSelect: boolean;
  options: { label: string; description: string }[];
};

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
