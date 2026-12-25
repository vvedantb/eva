import { test, expect } from "bun:test";
import {
  MAX_SETTLED_BACKGROUND_AGENTS,
  mergeBackgroundAgents,
  pruneSettledBackgroundAgents,
  runningBackgroundAgents,
  settleOrphanedBackgroundAgents,
} from "../convex/_sessions/backgroundAgents";
import { readStopTaskToolUseIds } from "../callback-src/providers/claimPendingTurnParse";

test("mergeBackgroundAgents upserts by toolUseId", () => {
  const merged = mergeBackgroundAgents(
    [
      {
        toolUseId: "tool-a",
        status: "running",
        startedAt: 100,
      },
    ],
    [
      {
        toolUseId: "tool-a",
        status: "completed",
        startedAt: 100,
        settledAt: 200,
      },
      {
        toolUseId: "tool-b",
        status: "running",
        startedAt: 150,
        description: "Find data model",
      },
    ],
  );

  expect(merged).toHaveLength(2);
  expect(merged.find((entry) => entry.toolUseId === "tool-a")).toMatchObject({
    status: "completed",
    settledAt: 200,
  });
  expect(merged.find((entry) => entry.toolUseId === "tool-b")).toMatchObject({
    description: "Find data model",
    status: "running",
  });
});

test("a restart of the same task supersedes its orphaned running entry", () => {
  const merged = mergeBackgroundAgents(
    [
      {
        toolUseId: "tool-old",
        taskId: "task-1",
        status: "running",
        startedAt: 100,
        backgrounded: true,
      },
    ],
    [
      {
        toolUseId: "tool-new",
        taskId: "task-1",
        status: "running",
        startedAt: 500,
      },
    ],
  );

  expect(merged).toHaveLength(2);
  expect(merged.find((entry) => entry.toolUseId === "tool-old")).toMatchObject({
    status: "superseded",
    settledAt: 500,
  });
  expect(merged.find((entry) => entry.toolUseId === "tool-new")).toMatchObject({
    status: "running",
  });

  const running = runningBackgroundAgents(merged, 600);
  expect(running).toHaveLength(1);
  expect(running[0]?.toolUseId).toBe("tool-new");
});

test("a restart leaves settled entries and other tasks alone", () => {
  const merged = mergeBackgroundAgents(
    [
      {
        toolUseId: "tool-done",
        taskId: "task-1",
        status: "completed",
        startedAt: 100,
        settledAt: 200,
      },
      {
        toolUseId: "tool-other",
        taskId: "task-2",
        status: "running",
        startedAt: 150,
      },
      {
        toolUseId: "tool-untracked",
        status: "running",
        startedAt: 160,
      },
    ],
    [
      {
        toolUseId: "tool-new",
        taskId: "task-1",
        status: "running",
        startedAt: 500,
      },
    ],
  );

  expect(merged.find((entry) => entry.toolUseId === "tool-done")).toMatchObject(
    {
      status: "completed",
      settledAt: 200,
    },
  );
  expect(
    merged.find((entry) => entry.toolUseId === "tool-other"),
  ).toMatchObject({ status: "running" });
  expect(
    merged.find((entry) => entry.toolUseId === "tool-untracked"),
  ).toMatchObject({ status: "running" });
  expect(runningBackgroundAgents(merged, 600).map((e) => e.toolUseId)).toEqual([
    "tool-other",
    "tool-untracked",
    "tool-new",
  ]);
});

test("readStopTaskToolUseIds unwraps Convex HTTP envelope", () => {
  expect(
    readStopTaskToolUseIds({
      status: "success",
      value: {
        prompt: null,
        attachmentUrls: [],
        stopTaskToolUseIds: ["tool-1", "tool-2"],
      },
    }),
  ).toEqual(["tool-1", "tool-2"]);

  expect(
    readStopTaskToolUseIds({
      prompt: null,
      stopTaskToolUseIds: ["tool-3"],
    }),
  ).toEqual(["tool-3"]);
});

test("mergeBackgroundAgents keeps running entries and only the newest settled ones", () => {
  const settled = Array.from(
    { length: MAX_SETTLED_BACKGROUND_AGENTS + 5 },
    (_, index) => ({
      toolUseId: `done-${index}`,
      status: "completed",
      startedAt: index,
      settledAt: 1000 + index,
    }),
  );
  const merged = mergeBackgroundAgents(settled, [
    { toolUseId: "live", status: "running", startedAt: 5000 },
  ]);

  expect(merged).toHaveLength(MAX_SETTLED_BACKGROUND_AGENTS + 1);
  expect(merged.some((entry) => entry.toolUseId === "done-0")).toBe(false);
  expect(merged.at(-2)?.toolUseId).toBe(
    `done-${MAX_SETTLED_BACKGROUND_AGENTS + 4}`,
  );
  expect(merged.at(-1)?.toolUseId).toBe("live");
});

test("pruneSettledBackgroundAgents never drops unsettled entries and returns the same array under the cap", () => {
  const running = Array.from(
    { length: MAX_SETTLED_BACKGROUND_AGENTS + 5 },
    (_, index) => ({
      toolUseId: `live-${index}`,
      status: "running",
      startedAt: index,
    }),
  );

  expect(pruneSettledBackgroundAgents(running)).toBe(running);
});

test("settleOrphanedBackgroundAgents caps settled entries and keeps the newly stale ones", () => {
  const settled = Array.from(
    { length: MAX_SETTLED_BACKGROUND_AGENTS },
    (_, index) => ({
      toolUseId: `done-${index}`,
      status: "completed",
      startedAt: index,
      settledAt: 1000 + index,
    }),
  );
  const result = settleOrphanedBackgroundAgents(
    [...settled, { toolUseId: "orphan", status: "running", startedAt: 5000 }],
    9000,
  );

  expect(result).toHaveLength(MAX_SETTLED_BACKGROUND_AGENTS);
  expect(result?.some((entry) => entry.toolUseId === "done-0")).toBe(false);
  expect(result?.at(-1)).toMatchObject({
    toolUseId: "orphan",
    status: "stale",
    settledAt: 9000,
  });
});

test("a running report that arrives after the end does not revive the agent", () => {
  const [agent] = mergeBackgroundAgents(
    [{ toolUseId: "a", status: "completed", startedAt: 1, settledAt: 5 }],
    [{ toolUseId: "a", status: "running", startedAt: 1, backgrounded: true }],
  );
  expect(agent).toEqual({
    toolUseId: "a",
    status: "completed",
    startedAt: 1,
    settledAt: 5,
    backgrounded: true,
  });
});
