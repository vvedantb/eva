import { expect, test } from "bun:test";
import { parseFindingsReport } from "../convex/_automationWorkflow/findings";

const FINDING = {
  title: "Missing guard",
  description: "Crashes on an empty list.",
  severity: "high",
  suggestedFix: "Add a check:\n```ts\nif (!rows.length) return [];\n```",
};
const REPORT = JSON.stringify({ summary: "One crash.", findings: [FINDING] });

test("reads findings that hold their own code fences", () => {
  for (const reply of [
    REPORT,
    `I read the services.\n\n\`\`\`json\n${REPORT}\n\`\`\``,
  ]) {
    expect(parseFindingsReport(reply)).toEqual({
      resultSummary:
        "One crash.\n\n- Missing guard (high): Crashes on an empty list.",
      findings: [{ id: "finding-0", ...FINDING }],
    });
  }
});

test("tells a clean report from an unreadable one", () => {
  expect(
    parseFindingsReport(JSON.stringify({ summary: "All good.", findings: [] })),
  ).toEqual({ resultSummary: "All good.", findings: [] });
  expect(parseFindingsReport("I found two problems.")).toBeNull();
});
