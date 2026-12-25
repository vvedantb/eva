import { describe, expect, it } from "bun:test";
import {
  closeProjectTaskTab,
  defaultProjectTaskTab,
  PROJECT_DETAILS_TAB,
  PROJECT_PREVIEW_PANEL_TAB,
  PROJECT_TASK_OPEN_TAB,
  projectPanelTabs,
  projectTaskTabList,
  projectTaskTabsTransition,
  type ProjectPanelTask,
  type ProjectSandboxTab,
  type ProjectTaskTabsAction,
  type ProjectTaskTabsState,
  type ProjectTaskTabsTransition,
} from "./projectSandboxTabs";

describe("projectTaskTabList", () => {
  it("adds a lone selected task as a tab", () => {
    expect(projectTaskTabList([], 903)).toEqual([903]);
    expect(projectTaskTabList([903], 907)).toEqual([903, 907]);
  });

  it("keeps the order and drops repeats", () => {
    expect(projectTaskTabList([907, 903, 907], 903)).toEqual([907, 903]);
  });

  it("closes the oldest past five tabs, never the selected one", () => {
    expect(projectTaskTabList([1, 2, 3, 4, 5], 6)).toEqual([2, 3, 4, 5, 6]);
    expect(projectTaskTabList([1, 2, 3, 4, 5, 6], 1)).toEqual([1, 3, 4, 5, 6]);
    expect(projectTaskTabList([1, 2, 3, 4, 5, 6], null)).toEqual([
      2, 3, 4, 5, 6,
    ]);
  });
});

describe("defaultProjectTaskTab", () => {
  it("opens on Review with a PR, else Preview while running, else Tasks", () => {
    const prUrl = "https://github.com/o/r/pull/1";
    expect(defaultProjectTaskTab({ sandboxStatus: "active", prUrl })).toBe(
      "task-review",
    );
    expect(defaultProjectTaskTab({ sandboxStatus: "active" })).toBe(
      "task-preview",
    );
    expect(defaultProjectTaskTab({ sandboxStatus: "closed" })).toBe("tasks");
  });
});

describe("closeProjectTaskTab", () => {
  it("shows the nearest tab, or Eva when none is left", () => {
    expect(closeProjectTaskTab([1, 2, 3], 2, 2)).toEqual({
      tabs: [1, 3],
      selected: 1,
    });
    expect(closeProjectTaskTab([1, 2, 3], 1, 1)).toEqual({
      tabs: [2, 3],
      selected: 2,
    });
    expect(closeProjectTaskTab([1], 1, 1)).toEqual({ tabs: [], selected: null });
    expect(closeProjectTaskTab([1, 2], 2, 1)).toEqual({ tabs: [2], selected: 2 });
    expect(closeProjectTaskTab([1, 2], null, 2)).toEqual({
      tabs: [1],
      selected: null,
    });
  });
});

const eva = (state: Partial<ProjectTaskTabsState> = {}): ProjectTaskTabsState => ({
  tabs: [],
  selected: null,
  panelTab: "tasks",
  ...state,
});

describe("projectTaskTabsTransition", () => {
  const rows: Array<{
    fix: string;
    state: ProjectTaskTabsState;
    action: ProjectTaskTabsAction;
    expected: ProjectTaskTabsTransition;
  }> = [
    {
      fix: "#1813 a task opens on its Review tab, not the Tasks list",
      state: eva({ tabs: [1] }),
      action: { type: "open", numId: 2 },
      expected: {
        kind: "show",
        tabs: [1, 2],
        target: { kind: "task", numId: 2, panelTab: PROJECT_TASK_OPEN_TAB },
        replace: false,
      },
    },
    {
      fix: "#1814 open from the Tasks list keeps the panel on Tasks",
      state: eva({ tabs: [1], panelTab: "tasks" }),
      action: { type: "openFromTasksList", numId: 2 },
      expected: {
        kind: "show",
        tabs: [1, 2],
        target: { kind: "task", numId: 2, panelTab: "tasks" },
        replace: false,
      },
    },
    {
      fix: "#1814 open from the Tasks list on a task keeps the panel on Tasks",
      state: eva({ tabs: [1], selected: 1, panelTab: "tasks" }),
      action: { type: "openFromTasksList", numId: 1 },
      expected: {
        kind: "show",
        tabs: [1],
        target: { kind: "task", numId: 1, panelTab: "tasks" },
        replace: false,
      },
    },
    {
      fix: "#1991 close of the shown tab shows its left neighbour in place",
      state: eva({ tabs: [1, 2, 3], selected: 2 }),
      action: { type: "close", numId: 2 },
      expected: {
        kind: "show",
        tabs: [1, 3],
        target: { kind: "task", numId: 1, panelTab: PROJECT_TASK_OPEN_TAB },
        replace: true,
      },
    },
    {
      fix: "#1991 close of the first shown tab shows its right neighbour",
      state: eva({ tabs: [1, 2, 3], selected: 1 }),
      action: { type: "close", numId: 1 },
      expected: {
        kind: "show",
        tabs: [2, 3],
        target: { kind: "task", numId: 2, panelTab: PROJECT_TASK_OPEN_TAB },
        replace: true,
      },
    },
    {
      fix: "#1991 close of the last tab shows Eva",
      state: eva({ tabs: [1], selected: 1 }),
      action: { type: "close", numId: 1 },
      expected: { kind: "show", tabs: [], target: { kind: "eva" }, replace: true },
    },
    {
      fix: "#1991 close of a background tab keeps the shown chat",
      state: eva({ tabs: [1, 2], selected: 2 }),
      action: { type: "close", numId: 1 },
      expected: { kind: "store", tabs: [2] },
    },
    {
      fix: "#1991 close on Eva keeps Eva",
      state: eva({ tabs: [1, 2] }),
      action: { type: "close", numId: 2 },
      expected: { kind: "store", tabs: [1] },
    },
    {
      fix: "select of the shown chat does nothing",
      state: eva({ tabs: [1], selected: 1 }),
      action: { type: "select", numId: 1 },
      expected: { kind: "none" },
    },
  ];

  for (const row of rows) {
    it(row.fix, () => {
      expect(projectTaskTabsTransition(row.state, row.action)).toEqual(
        row.expected,
      );
    });
  }
});

describe("projectPanelTabs", () => {
  const prUrl = "https://github.com/o/r/pull/1";
  const evaLeading: ReturnType<typeof projectPanelTabs>["leading"] = [
    "tasks",
    PROJECT_DETAILS_TAB,
    PROJECT_PREVIEW_PANEL_TAB,
    "replies",
  ];
  const rows: Array<{
    fix: string;
    task: ProjectPanelTask<{ sandboxStatus?: string; prUrl?: string }>;
    panelTab: ProjectSandboxTab;
    expected: ReturnType<typeof projectPanelTabs>;
  }> = [
    {
      fix: "#1813 Tasks leads a task with a PR and stays shown",
      task: { kind: "loaded", task: { sandboxStatus: "active", prUrl } },
      panelTab: "tasks",
      expected: {
        active: "tasks",
        leading: [
          "tasks",
          "task-preview",
          "task-browser",
          "task-review",
          "task-files",
          "task-replies",
        ],
      },
    },
    {
      fix: "#1813 Tasks leads an idle task and is its default",
      task: { kind: "loaded", task: { sandboxStatus: "closed" } },
      panelTab: "replies",
      expected: { active: "tasks", leading: ["tasks", "task-replies"] },
    },
    {
      fix: "#1813 a task's open tab shows its Review once it has a PR",
      task: { kind: "loaded", task: { prUrl } },
      panelTab: PROJECT_TASK_OPEN_TAB,
      expected: {
        active: "task-review",
        leading: ["tasks", "task-review", "task-replies"],
      },
    },
    {
      fix: "#1813 Tasks leads while the task loads",
      task: { kind: "loading" },
      panelTab: "task-review",
      expected: { active: "tasks", leading: ["tasks"] },
    },
    {
      fix: "Eva hides a task tab behind Tasks",
      task: { kind: "none" },
      panelTab: "task-review",
      expected: {
        active: "tasks",
        leading: evaLeading,
      },
    },
    {
      fix: "Eva hides the sandbox Review tab behind Tasks",
      task: { kind: "none" },
      panelTab: "review",
      expected: {
        active: "tasks",
        leading: evaLeading,
      },
    },
    {
      fix: "Details opens beside Eva",
      task: { kind: "none" },
      panelTab: PROJECT_DETAILS_TAB,
      expected: { active: PROJECT_DETAILS_TAB, leading: evaLeading },
    },
    {
      fix: "a task shows its own tabs, not the project's Details",
      task: { kind: "loaded", task: { prUrl } },
      panelTab: PROJECT_DETAILS_TAB,
      expected: {
        active: "task-review",
        leading: ["tasks", "task-review", "task-replies"],
      },
    },
  ];

  for (const row of rows) {
    it(row.fix, () => {
      expect(projectPanelTabs(row.task, row.panelTab)).toEqual(row.expected);
    });
  }
});
