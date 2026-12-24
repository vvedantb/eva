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
  numId: number,
  facts: Partial<ProjectTaskFacts> = {},
): ProjectTaskFacts {
  return {
    id,
    numId,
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
      task(w.id, w.numId ?? 0, { status: "in_progress" }),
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
  test("a done task is launched; a started one is in review with a live PR or an open ask", () => {
    expect(projectTaskStage({ status: "done", prState: "merged" })).toBe(
      "launched",
    );
    expect(projectTaskStage({ status: "done" })).toBe("launched");
    expect(projectTaskStage({ status: "done", prState: "open" })).toBe("launched");
    expect(projectTaskStage({ status: "in_progress" })).toBe("in_progress");
    expect(projectTaskStage({ status: "in_progress", prState: "draft" })).toBe("in_review");
    expect(projectTaskStage({ status: "in_progress", waitsOnPerson: true })).toBe("in_review");
    expect(projectTaskStage({ status: "draft" })).toBe("todo");
  });

  test("a project is done only once a person marks it; else todo until a task starts, then in progress", () => {
    expect(projectStatus([], {}).stage).toBe("todo");
    expect(
      projectStatus([task("a", 1), task("b", 2, { status: "draft" })], {})
        .stage,
    ).toBe("todo");
    const finished = [
      task("a", 1, { status: "done", prState: "merged" }),
      task("b", 2, { status: "done" }),
    ];
    expect(projectStatus(finished, {}).stage).toBe("in_progress");
    expect(projectStatus(finished, { completedAt: 1 }).stage).toBe("done");
    expect(projectStatus([], { completedAt: 1 }).stage).toBe("done");
    expect(
      projectStatus([task("a", 1, { status: "in_progress" })], { completedAt: 1 }).stage,
    ).toBe("done");
    const reopened = projectStatus(
      [
        task("a", 1, { status: "done", prState: "merged" }),
        task("c", 3, { approved: false }),
      ],
      {},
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
        {},
      ).stage,
    ).toBe("in_progress");
    const reviewing = projectStatus(
      [task("a", 1, { status: "in_progress" }), task("b", 2)],
      {},
    );
    expect(reviewing.stage).toBe("in_progress");
    expect(reviewing.counts).toEqual({
      working: 0,
      blocked: 0,
      idle: 2,
      archived: 0,
    });
  });

  test("a project is In Review while its chat or an open session waits on a person", () => {
    const running = task("a", 1, { status: "in_progress" });
    const asked = task("b", 2, { status: "in_progress", waitsOnPerson: true });
    expect(projectStatus([running, asked], {}).stage).toBe("in_review");
    expect(projectStatus([running], { waitsOnPerson: true }).stage).toBe("in_review");
    expect(projectStatus([], { waitsOnPerson: true }).stage).toBe("in_review");
    expect(
      projectStatus([running, { ...asked, status: "done" }], {}).stage,
    ).toBe("in_progress");
    expect(
      projectStatus([asked], { completedAt: 1, waitsOnPerson: true }).stage,
    ).toBe("done");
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
        task("a", 1, { status: "in_progress", prState: "open" }),
      ),
    ).toBe("review");
    expect(
      projectTaskNeedsYou(task("a", 1, { status: "in_progress" })),
    ).toBeUndefined();
    expect(
      projectTaskNeedsYou(
        task("a", 1, { status: "in_progress", prState: "open", runPending: true }),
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
    expect(projectStatus([waiting], {}).stage).toBe("in_progress");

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
        task("a", 1, { status: "in_progress", prState: "closed" }),
      ),
    ).toBe("pr_closed");
    expect(
      projectTaskNeedsYou(
        task("a", 1, { status: "in_progress", prState: "open" }),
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
    ["done with an open PR", { status: "done", prState: "open" }, "archived"],
    [
      "PR open, agent still running",
      { status: "in_progress", prState: "open", runPending: true },
      "working",
    ],
    ["run ended, no PR", { status: "in_progress" }, "idle"],
    ["Eva replies in its chat", { status: "in_progress", turnOpen: true }, "working"],
    ["review, draft PR", { status: "in_progress", prState: "draft" }, "idle"],
    ["review, PR merged", { status: "in_progress", prState: "merged" }, "idle"],
    ["review, PR open", { status: "in_progress", prState: "open" }, "blocked"],
    [
      "ask for the coordinator",
      { status: "in_progress", openAsk: "coordinator" },
      "working",
    ],
    ["ask for a person", { status: "in_progress", openAsk: "person" }, "blocked"],
    ["first failure", { halted: "failed" }, "idle"],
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
  ];
  test.each(cases)("%s", (_name, facts, expected) => {
    expect(projectTaskDisplayStatus(task("a", 1, facts))).toBe(expected);
  });
});
