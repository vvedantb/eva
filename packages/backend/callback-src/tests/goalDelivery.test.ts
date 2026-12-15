import { expect, test } from "bun:test";
import { createGoalWriter } from "../providers/claudeGoalSync.js";
import type { ClaudeGoal } from "../parse/claudeGoal.js";

const active: ClaudeGoal = { objective: "finish", status: "active", checks: 0 };

test("a failed goal clear stays dirty until acknowledged", async () => {
  const retries: Array<() => void> = [];
  const writes: Array<ClaudeGoal | null> = [];
  const send = createGoalWriter(
    async (value) => {
      writes.push(value);
      if (writes.length === 1) throw new Error("offline");
    },
    (resume) => retries.push(resume),
  );
  send(null);
  await Promise.resolve();
  expect(retries).toHaveLength(1);
  retries[0]?.();
  await Promise.resolve();
  send(null);
  expect(writes).toEqual([null, null]);
});

test("newer goals supersede old retry payloads", async () => {
  const writes: Array<ClaudeGoal | null> = [];
  const retries: Array<() => void> = [];
  const send = createGoalWriter(
    async (value) => {
      writes.push(value);
      if (writes.length === 1) throw new Error("offline");
    },
    (resume) => retries.push(resume),
  );
  send(active);
  send({ ...active, checks: 1 });
  await Promise.resolve();
  send(null);
  retries[0]?.();
  expect(writes).toEqual([active, null]);
});
