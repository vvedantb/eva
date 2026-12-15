import { expect, test } from "bun:test";
import {
  shouldCoalesceTaskEvent,
  TASK_EVENT_COALESCE_MS,
} from "../convex/_agentTasks/taskEventCoalesce";

test("shouldCoalesceTaskEvent merges same actor+field inside the window", () => {
  const now = 1_000_000;
  expect(
    shouldCoalesceTaskEvent(
      { field: "description", actorId: "user1", at: now - 60_000 },
      { field: "description", actorId: "user1", now },
    ),
  ).toBe(true);
});

test("shouldCoalesceTaskEvent rejects outside the window", () => {
  const now = 1_000_000;
  expect(
    shouldCoalesceTaskEvent(
      {
        field: "description",
        actorId: "user1",
        at: now - TASK_EVENT_COALESCE_MS - 1,
      },
      { field: "description", actorId: "user1", now },
    ),
  ).toBe(false);
});

test("shouldCoalesceTaskEvent rejects different field or actor", () => {
  const now = 1_000_000;
  expect(
    shouldCoalesceTaskEvent(
      { field: "description", actorId: "user1", at: now - 1_000 },
      { field: "title", actorId: "user1", now },
    ),
  ).toBe(false);
  expect(
    shouldCoalesceTaskEvent(
      { field: "description", actorId: "user1", at: now - 1_000 },
      { field: "description", actorId: "user2", now },
    ),
  ).toBe(false);
});
