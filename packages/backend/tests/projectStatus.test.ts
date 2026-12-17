import { describe, expect, test } from "bun:test";
import {
  projectStatus,
  projectTaskDisplayStatus,
  projectTaskNeedsYou,
  projectTaskStage,
  projectTaskWaitsForCoordinator,
  tasksToStart,
  type ProjectTaskFacts,
} from "@eva/shared/projectStatus";

function task(
  id: string,
  taskNumber: number,
  facts: Partial<ProjectTaskFacts> = {},
): ProjectTaskFacts {
  return {
    id,
    taskNumber,
    status: "todo",
    approved: true,
    usageLimited: false,
    runPending: false,
    turnOpen: false,
    opus: false,
    ...facts,
  };
}

describe("tasksToStart", () => {
  test("starts approved tasks together; a failed one blocks nobody", () => {
    expect(tasksToStart([task("a", 1), task("b", 2)], 2)).toEqual(["a", "b"]);
    const cFailed = task("c", 3, { halted: "failed" });
    expect(tasksToStart([task("b", 2), cFailed], 2)).toEqual(["b"]);
  });

  test("starts every ready task at once, in task number order", () => {
    const running = [task("run1", 1, { status: "in_progress" })];
    const waiting = [task("w9", 9), task("w5", 5), task("w7", 7)];
    expect(tasksToStart([...running, ...waiting], 2)).toEqual(["w5", "w7", "w9"]);
    const started = waiting.map((w) =>
      task(w.id, w.taskNumber ?? 0, { status: "in_progress" }),
    );
    expect(tasksToStart([...running, ...started], 2)).toEqual([]);
  });

  test("skips unapproved, halted, pending and usage-limited work", () => {
    expect(
      tasksToStart([
        task("unapproved", 1, { approved: false }),
        task("stopped", 2, { halted: "cancelled" }),
        task("retrying", 3, { runPending: true }),
      ], 2),
    ).toEqual([]);
    expect(
      tasksToStart([task("limited", 1, { usageLimited: true }), task("x", 2)], 2),
    ).toEqual([]);
  });

  test("an Opus task waits for a free Opus slot while other tasks start", () => {
    const running = task("running", 1, {
      status: "in_progress",
      runPending: true,
      opus: true,
    });
    const ready = [
      task("opusA", 2, { opus: true }),
      task("opusB", 3, { opus: true }),
      task("sonnet", 4),
    ];
    expect(tasksToStart([running, ...ready], 2)).toEqual(["opusA", "sonnet"]);
    expect(tasksToStart([running, ...ready], 1)).toEqual(["sonnet"]);
  });
});

describe("project status", () => {
  test("a task is launched only once done and merged", () => {
    expect(projectTaskStage({ status: "done", prState: "merged" })).toBe(
      "launched",
    );
    expect(projectTaskStage({ status: "done" })).toBe("launched");
    expect(projectTaskStage({ status: "done", prState: "open" })).toBe(
      "in_review",
    );
    expect(projectTaskStage({ status: "business_review" })).toBe("in_review");
    expect(projectTaskStage({ status: "draft" })).toBe("todo");
  });

  test("a project is done only once a person marks it; else todo until a task starts, then in progress", () => {
    expect(projectStatus([], undefined).stage).toBe("todo");
    expect(
      projectStatus([task("a", 1), task("b", 2, { status: "draft" })], undefined)
        .stage,
    ).toBe("todo");
    const finished = [
      task("a", 1, { status: "done", prState: "merged" }),
      task("b", 2, { status: "cancelled" }),
    ];
    expect(projectStatus(finished, undefined).stage).toBe("in_progress");
    expect(projectStatus(finished, 1).stage).toBe("done");
    expect(projectStatus([], 1).stage).toBe("done");
    expect(
      projectStatus([task("a", 1, { status: "in_progress" })], 1).stage,
    ).toBe("done");
    const reopened = projectStatus(
      [
        task("a", 1, { status: "done", prState: "merged" }),
        task("c", 3, { approved: false }),
      ],
      undefined,
    );
    expect(reopened.stage).toBe("in_progress");
    expect(reopened.needsYou).toEqual([]);
    expect(reopened.counts).toEqual({
      working: 0,
      blocked: 0,
      idle: 1,
      archived: 1,
    });
    expect(
      projectStatus(
        [task("a", 1, { status: "in_progress" }), task("b", 2)],
        undefined,
      ).stage,
    ).toBe("in_progress");
    const reviewing = projectStatus(
      [task("a", 1, { status: "code_review" }), task("b", 2)],
      undefined,
    );
    expect(reviewing.stage).toBe("in_progress");
    expect(reviewing.counts).toEqual({
      working: 0,
      blocked: 0,
      idle: 2,
      archived: 0,
    });
  });

  test("a first failure is the coordinator's; a failure after its retry needs a person", () => {
    expect(
      projectTaskNeedsYou(task("a", 1, { halted: "failed" })),
    ).toBeUndefined();
    expect(
      projectTaskNeedsYou(
        task("a", 1, { halted: "failed", coordinatorRetries: 0 }),
      ),
    ).toBeUndefined();
    expect(
      projectTaskNeedsYou(
        task("a", 1, { halted: "failed", coordinatorRetries: 1 }),
      ),
    ).toBe("failed");
  });

  test("review needs the task's own open PR", () => {
    expect(
      projectTaskNeedsYou(
        task("a", 1, { status: "code_review", prState: "open" }),
      ),
    ).toBe("review");
    expect(
      projectTaskNeedsYou(task("a", 1, { status: "code_review" })),
    ).toBeUndefined();
    expect(
      projectTaskNeedsYou(
        task("a", 1, { status: "code_review", prState: "open", runPending: true }),
      ),
    ).toBeUndefined();
  });

  test("an open ask waits for the coordinator, then for a person", () => {
    const waiting = task("a", 1, {
      status: "in_progress",
      openAsk: "coordinator",
    });
    expect(projectTaskWaitsForCoordinator(waiting)).toBe(true);
    expect(projectTaskNeedsYou(waiting)).toBeUndefined();
    expect(projectTaskStage(waiting)).toBe("in_progress");
    expect(projectStatus([waiting], undefined).stage).toBe("in_progress");

    const passed = task("a", 1, { status: "in_progress", openAsk: "person" });
    expect(projectTaskWaitsForCoordinator(passed)).toBe(false);
    expect(projectTaskNeedsYou(passed)).toBe("question");
    expect(
      projectTaskWaitsForCoordinator(task("a", 1, { status: "in_progress" })),
    ).toBe(false);
  });

  test("says why a task needs a person", () => {
    expect(
      projectTaskNeedsYou(
        task("a", 1, { status: "business_review", prState: "closed" }),
      ),
    ).toBe("pr_closed");
    expect(
      projectTaskNeedsYou(
        task("a", 1, { status: "code_review", prState: "open" }),
      ),
    ).toBe("review");
    expect(projectTaskNeedsYou(task("a", 1, { usageLimited: true }))).toBe(
      "usage_limit",
    );
    expect(projectTaskNeedsYou(task("a", 1))).toBeUndefined();
  });
});

describe("projectTaskDisplayStatus", () => {
  const cases: Array<[string, Partial<ProjectTaskFacts>, string]> = [
    ["running", { status: "in_progress", runPending: true }, "working"],
    ["unapproved todo", { approved: false }, "idle"],
    ["unapproved draft", { status: "draft", approved: false }, "idle"],
    ["handed to the coordinator", { withCoordinator: true }, "idle"],
    ["PR open", { status: "done", prState: "open" }, "blocked"],
    [
      "PR open, agent still running",
      { status: "code_review", prState: "open", runPending: true },
      "working",
    ],
    ["code review, no PR", { status: "code_review" }, "idle"],
    ["business review, no PR", { status: "business_review" }, "idle"],
    ["review, draft PR", { status: "business_review", prState: "draft" }, "idle"],
    ["review, PR merged", { status: "business_review", prState: "merged" }, "idle"],
    ["review, PR open", { status: "business_review", prState: "open" }, "blocked"],
    [
      "ask for the coordinator",
      { status: "in_progress", openAsk: "coordinator" },
      "working",
    ],
    ["ask for a person", { status: "in_progress", openAsk: "person" }, "blocked"],
    ["first failure", { status: "in_progress", halted: "failed" }, "working"],
    [
      "failure after the retry",
      { status: "in_progress", halted: "failed", coordinatorRetries: 1 },
      "blocked",
    ],
    ["stopped", { halted: "cancelled" }, "blocked"],
    ["PR closed", { status: "in_progress", prState: "closed" }, "blocked"],
    ["usage limit", { status: "in_progress", usageLimited: true }, "blocked"],
    ["approved, waits for a slot", {}, "idle"],
    ["done and merged", { status: "done", prState: "merged" }, "archived"],
    ["done with no PR", { status: "done" }, "archived"],
    ["cancelled", { status: "cancelled", approved: false }, "archived"],
  ];
  test.each(cases)("%s", (_name, facts, expected) => {
    expect(projectTaskDisplayStatus(task("a", 1, facts))).toBe(expected);
  });
});
