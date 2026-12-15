import { expect, test } from "bun:test";
import { buildImplementationPrompt } from "../convex/_agentTasks/prompts";

test("buildImplementationPrompt uses the task scope for project tasks", () => {
  const prompt = buildImplementationPrompt(
    { title: "Add dark mode", taskNumber: 12 },
    "eva/task-12",
    false,
    "apps/web",
    "vvedantb",
    "eva",
  );

  expect(prompt).toContain("feat(task-12): Add dark mode");
  expect(prompt).not.toContain("edit:");
});

test("buildImplementationPrompt uses feat for quick tasks", () => {
  const prompt = buildImplementationPrompt(
    { title: "Tiny tweak" },
    "eva/qt-1",
    true,
    "apps/web",
    "vvedantb",
    "eva",
  );

  expect(prompt).toContain("feat: Tiny tweak");
});
