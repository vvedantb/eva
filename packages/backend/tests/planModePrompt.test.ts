import { expect, test } from "bun:test";
import { buildEditPrompt } from "../convex/_sessions/prompts";
import { taskOwnerPrompt } from "../convex/_sessions/sessionPrompt";

test("sessions no longer enter plan mode or inject plan.md as an approved plan", () => {
  const prompt = buildEditPrompt({
    repo: { owner: "vvedantb", name: "eva", baseBranch: "main" },
    branchName: "eva/session-1",
    message: "ship it",
    rootDirectory: "",
    customInstructionsBlock: "",
  });
  expect(prompt).not.toContain("You are in plan mode");
  expect(prompt).not.toContain("ExitPlanMode");
  expect(prompt).not.toContain("Approved plan:");
  expect(prompt).not.toContain("Follow this plan when implementing");
});

test("a task turn carries the task brief once", () => {
  const task = {
    title: "Fix export",
    description: "Export the orders table as CSV.",
    tags: ["backend"],
    status: "in_progress",
  };
  const firstTurn = buildEditPrompt({
    repo: { owner: "vvedantb", name: "eva", baseBranch: "main" },
    branchName: "eva/task-1",
    message: taskOwnerPrompt(task, `## Description: ${task.description}`).message,
    rootDirectory: "",
    customInstructionsBlock: "",
  });
  const laterTurn = buildEditPrompt({
    repo: { owner: "vvedantb", name: "eva", baseBranch: "main" },
    branchName: "eva/task-1",
    message: taskOwnerPrompt(task, "also add a header row").message,
    rootDirectory: "",
    customInstructionsBlock: "",
    followUp: true,
  });
  expect(firstTurn.split(task.description)).toHaveLength(2);
  expect(laterTurn.split(task.description)).toHaveLength(2);
});
