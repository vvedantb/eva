import { expect, test } from "bun:test";
import fc from "fast-check";
import { buildImplementationPrompt } from "../../convex/_agentTasks/prompts";

const requestTextArb = fc
  .array(fc.stringMatching(/^[a-z0-9]{1,10}$/), { minLength: 1, maxLength: 12 })
  .map((words) => words.join(" "));

function occurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

test("338552394: reviewer name and date annotations never leak into the edit commit message", () => {
  fc.assert(
    fc.property(
      fc.array(requestTextArb, { minLength: 1, maxLength: 4 }),
      fc.boolean(),
      (texts, isQuickTask) => {
        const taskComments = texts.map((text, index) => ({
          commitText: text,
          promptText: `[REVIEWERQ${index}X · 4 Jun 2026] ${text}`,
        }));
        const prompt = buildImplementationPrompt(
          { title: "Task title", taskNumber: 7 },
          "eva/task-abc",
          isQuickTask,
          "",
          "owner",
          "repo",
          taskComments,
        );
        expect(prompt).toContain("## Task comments:");
        const latest = texts[texts.length - 1] ?? "";
        expect(prompt).toContain(`edit: ${latest.slice(0, 120)}`);
        taskComments.forEach((_, index) => {
          expect(occurrences(prompt, `REVIEWERQ${index}X`)).toBe(1);
        });
      },
    ),
  );
});
