import { describe, expect, it } from "bun:test";
import {
  QUICK_TASK_LIST_DEFAULTS,
  applyQuickTaskFilters,
  clearedQuickTaskFilters,
  formatEntityNumLabel,
  groupByBoardColumn,
  groupByReviewer,
  priorityCompare,
  quickTaskFilterChips,
  runAllPlan,
  startAll,
  toggleQuickTaskStatus,
} from "@eva/shared";
import type { Id } from "@eva/backend";
import { z } from "zod";

const userId = (id: string) => z.custom<Id<"users">>().parse(id);
const reviewBy = (...asks: [string, number][]) => ({
  askedAt: asks[0]?.[1] ?? 0,
  waitingOn: asks.map(([id, askedAt]) => ({ userId: userId(id), askedAt })),
});

describe("task meta", () => {
  it("files work into the four columns: an open ask puts it In Review, and Done beats the ask", () => {
    const review = reviewBy(["sam", 5]);
    const sections = groupByBoardColumn([
      { id: "a", workStatus: "done" as const, review },
      { id: "b", workStatus: "todo" as const },
      { id: "c", workStatus: "in_progress" as const, review },
      { id: "d", workStatus: "todo" as const, review },
      { id: "e", workStatus: "in_progress" as const },
    ]);
    expect(sections.map((section) => [section.column, section.rows.map((row) => row.id)])).toEqual([
      ["todo", ["b"]],
      ["in_progress", ["e"]],
      ["in_review", ["c", "d"]],
      ["done", ["a"]],
    ]);
  });

  it("groups In Review by the person asked first, the viewer's group first and the longest wait on top", () => {
    const groups = groupByReviewer(
      [
        { id: "a", review: reviewBy(["priya", 30]) },
        { id: "b", review: reviewBy(["sam", 10], ["priya", 20]) },
        { id: "c", review: reviewBy(["priya", 25]) },
        { id: "d", review: reviewBy(["tom", 5]) },
      ],
      "priya",
    );
    expect(groups.map((group) => [group.userId, group.oldestAskedAt, group.rows.map((row) => row.id)])).toEqual([
      ["priya", 25, ["c", "a"]],
      ["tom", 5, ["d"]],
      ["sam", 10, ["b"]],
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
      { key: "statuses", text: "3 Statuses" },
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
