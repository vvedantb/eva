import { expect, test } from "bun:test";
import { buildEditPrompt } from "../convex/_sessions/prompts";
import { workSessionPrompt } from "../convex/_sessions/sessionPrompt";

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

test("a session turn carries the session brief once", () => {
  const task = {
    title: "Fix export",
    description: "Export the orders table as CSV.",
    tags: ["backend"],
    workStatus: "in_progress",
  };
  const firstTurn = buildEditPrompt({
    repo: { owner: "vvedantb", name: "eva", baseBranch: "main" },
    branchName: "eva/session-1",
    message: workSessionPrompt(task, `## Description: ${task.description}`).message,
    rootDirectory: "",
    customInstructionsBlock: "",
  });
  const laterTurn = buildEditPrompt({
    repo: { owner: "vvedantb", name: "eva", baseBranch: "main" },
    branchName: "eva/session-1",
    message: workSessionPrompt(task, "also add a header row").message,
    rootDirectory: "",
    customInstructionsBlock: "",
    followUp: true,
  });
  expect(firstTurn.split(task.description)).toHaveLength(2);
  expect(laterTurn.split(task.description)).toHaveLength(2);
});
