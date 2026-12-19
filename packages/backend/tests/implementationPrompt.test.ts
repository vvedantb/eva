import { expect, test } from "bun:test";
import { buildImplementationPrompt } from "../convex/_agentTasks/prompts";

test("buildImplementationPrompt uses the task scope for project tasks", () => {
  const prompt = buildImplementationPrompt({
    task: { title: "Add dark mode", taskNumber: 12 },
    isQuickTask: false,
    rootDirectory: "apps/web",
  });

  expect(prompt).toContain("feat(task-12): Add dark mode");
  expect(prompt).not.toContain("edit:");
});

test("buildImplementationPrompt uses feat for quick tasks", () => {
  const prompt = buildImplementationPrompt({
    task: { title: "Tiny tweak" },
    isQuickTask: true,
    rootDirectory: "apps/web",
  });

  expect(prompt).toContain("feat: Tiny tweak");
});
