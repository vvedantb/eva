import { expect, test } from "bun:test";
import { projectActivityAt } from "./projectView";

test("a chat message or a finished turn counts as project activity", () => {
  expect(projectActivityAt({ _creationTime: 100, updatedAt: 500 })).toBe(500);
  expect(projectActivityAt({ _creationTime: 50, updatedAt: 60, lastPersonMessageAt: 900 })).toBe(900);
  expect(projectActivityAt({ _creationTime: 40, lastTurnFinishedAt: 700 })).toBe(700);
});
