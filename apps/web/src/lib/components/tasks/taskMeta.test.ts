import { describe, expect, it } from "bun:test";
import {
  QUICK_TASK_LIST_DEFAULTS,
  applyQuickTaskFilters,
  clearedQuickTaskFilters,
  formatEntityNumLabel,
  groupByTaskStatus,
  priorityCompare,
  quickTaskFilterChips,
  runAllPlan,
  startAll,
  statusWorkflowOrder,
  toggleQuickTaskStatus,
} from "@eva/shared";

describe("task meta", () => {
  it("groups tasks into every status section in workflow order, keeping input order and dropping drafts", () => {
    const sections = groupByTaskStatus([
      { id: "a", workStatus: "done" as const },
      { id: "b", workStatus: "todo" as const },
      { id: "c", workStatus: "draft" as const },
      { id: "d", workStatus: "done" as const },
    ]);
    expect(sections.map((section) => [section.status, section.tasks.map((task) => task.id)])).toEqual([
      ["todo", ["b"]],
      ["in_progress", []],
      ["business_review", []],
      ["code_review", []],
      ["done", ["a", "d"]],
      ["cancelled", []],
    ]);
  });

  it("opens the quick-task list without drafts, newest update first", () => {
    const shown = applyQuickTaskFilters(
      [
        { id: "old", title: "Old", workStatus: "todo" as const, _creationTime: 0, createdAt: 1, updatedAt: 1 },
        { id: "draft", title: "D", workStatus: "draft" as const, _creationTime: 0, createdAt: 1, updatedAt: 4 },
        { id: "new", title: "New", workStatus: "todo" as const, _creationTime: 0, createdAt: 1, updatedAt: 2 },
      ],
      QUICK_TASK_LIST_DEFAULTS,
      10,
    );
    expect(shown.map((task) => task.id)).toEqual(["new", "old"]);
  });

  it("searches, filters and sorts the quick-task list as the toolbar picks", () => {
    const day = 24 * 60 * 60 * 1000;
    const now = 100 * day;
    const tasks = [
      { id: "a", title: "Fix footer", workStatus: "todo" as const, _creationTime: 0, createdAt: now - day, updatedAt: 1, createdBy: "u1", tags: ["ui"], priority: "low" as const },
      { id: "b", title: "Bump deps", description: "footer too", workStatus: "done" as const, _creationTime: 0, createdAt: now - 2 * day, updatedAt: 2, createdBy: "u2", priority: "urgent" as const },
      { id: "c", title: "Old footer", workStatus: "todo" as const, _creationTime: 0, createdAt: now - 40 * day, updatedAt: 3, createdBy: "u1" },
    ];
    const pick = (patch: Partial<typeof QUICK_TASK_LIST_DEFAULTS>) =>
      applyQuickTaskFilters(tasks, { ...QUICK_TASK_LIST_DEFAULTS, ...patch }, now).map((task) => task.id);
    expect(pick({ q: "FOOTER", sortField: "priority" })).toEqual(["b", "a", "c"]);
    expect(pick({ timeRange: "30d", sortField: "created", sortDir: "asc" })).toEqual(["b", "a"]);
    expect(pick({ user: "u1", tags: ["ui"] })).toEqual(["a"]);
    expect(pick({ statuses: ["done"] })).toEqual(["b"]);
    expect(pick({ sortField: "title", sortDir: "asc" })).toEqual(["b", "a", "c"]);
  });

  it("names the active filters as chips and clears them back to the defaults", () => {
    const filters = { ...QUICK_TASK_LIST_DEFAULTS, user: "u1", statuses: toggleQuickTaskStatus(QUICK_TASK_LIST_DEFAULTS.statuses, "done") };
    expect(quickTaskFilterChips(filters, { user: () => "Ada" })).toEqual([
      { key: "user", text: "Created by: ", person: "Ada" },
      { key: "statuses", text: "5 Statuses" },
    ]);
    expect(quickTaskFilterChips({ ...filters, ...clearedQuickTaskFilters() }, { user: () => undefined })).toEqual([]);
    expect(toggleQuickTaskStatus(["todo"], "todo")).toEqual(["todo"]);
  });

  it("runs only the user's own To Do tasks on Run All and counts the ones that fail to start", async () => {
    const plan = runAllPlan(
      [
        { id: "mine", workStatus: "todo" as const, createdBy: "me" },
        { id: "theirs", workStatus: "todo" as const, createdBy: "them" },
        { id: "done", workStatus: "done" as const, createdBy: "me" },
        { id: "broken", workStatus: "todo" as const, createdBy: "me" },
      ],
      "me",
    );
    expect(plan.owned.map((task) => task.id)).toEqual(["mine", "broken"]);
    expect(plan.skippedCount).toBe(1);
    const failed = await startAll(plan.owned, async (task) => {
      if (task.id === "broken") throw new Error("already running");
    });
    expect(failed).toBe(1);
  });

  it("sorts drafts after every shown status", () => {
    expect(statusWorkflowOrder("todo")).toBe(0);
    expect(statusWorkflowOrder("draft")).toBe(6);
  });

  it("labels numbers, nested under a project when there is one", () => {
    expect(formatEntityNumLabel({ numId: 12 })).toBe("#12");
    expect(formatEntityNumLabel({ numId: 12, projectNumId: 3 })).toBe("#3/12");
    expect(formatEntityNumLabel({})).toBeNull();
  });

  it("ranks no priority below low and urgent above high", () => {
    expect(priorityCompare(undefined, "low")).toBeLessThan(0);
    expect(priorityCompare("urgent", "high")).toBeGreaterThan(0);
  });
});
