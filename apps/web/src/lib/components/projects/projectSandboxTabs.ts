import { PROJECT_PREVIEW_TAB } from "@eva/shared/projectPreview";
import { ROUTINES_TAB } from "@eva/shared/projectView";
import {
  isTaskRouteSandboxTab,
  type TaskRouteSandboxTab,
} from "@/lib/search-params";

const PROJECT_TASK_TABS = [
  "task-preview",
  "task-browser",
  "task-review",
  "task-files",
  "task-replies",
] as const;
export type ProjectTaskTab = (typeof PROJECT_TASK_TABS)[number];

export function isProjectTaskTab(value: string): value is ProjectTaskTab {
  return PROJECT_TASK_TABS.some((tab) => tab === value);
}

const MAX_PROJECT_TASK_TABS = 5;

export function projectTaskTabList(
  tasks: ReadonlyArray<number>,
  selected: number | null,
): number[] {
  const unique = [...new Set(tasks)];
  const all =
    selected === null || unique.includes(selected)
      ? unique
      : [...unique, selected];
  const others = all.filter((numId) => numId !== selected);
  const room = MAX_PROJECT_TASK_TABS - (selected === null ? 0 : 1);
  const kept = new Set(others.slice(Math.max(0, others.length - room)));
  return all.filter((numId) => numId === selected || kept.has(numId));
}

export function closeProjectTaskTab(
  tabs: ReadonlyArray<number>,
  selected: number | null,
  closed: number,
): { tabs: number[]; selected: number | null } {
  const rest = tabs.filter((numId) => numId !== closed);
  if (closed !== selected) return { tabs: rest, selected };
  const index = tabs.indexOf(closed);
  return { tabs: rest, selected: rest.at(Math.max(0, index - 1)) ?? null };
}

export interface ProjectTaskTabsState {
  tabs: ReadonlyArray<number>;
  selected: number | null;
  panelTab: ProjectSandboxTab;
}

export type ProjectTaskTabsAction =
  | { type: "open"; numId: number }
  | { type: "openFromTasksList"; numId: number }
  | { type: "select"; numId: number | null }
  | { type: "close"; numId: number };

type ProjectChatTarget =
  | { kind: "eva" }
  | { kind: "task"; numId: number; panelTab: ProjectSandboxTab };

export type ProjectTaskTabsTransition =
  | { kind: "none" }
  | { kind: "store"; tabs: number[] }
  | {
      kind: "show";
      tabs: number[];
      target: ProjectChatTarget;
      replace: boolean;
    };

function showChat(
  tabs: number[],
  numId: number | null,
  replace: boolean,
  panelTab: ProjectSandboxTab = PROJECT_TASK_OPEN_TAB,
): ProjectTaskTabsTransition {
  return {
    kind: "show",
    tabs,
    target: numId === null ? { kind: "eva" } : { kind: "task", numId, panelTab },
    replace,
  };
}

export function projectTaskTabsTransition(
  state: ProjectTaskTabsState,
  action: ProjectTaskTabsAction,
): ProjectTaskTabsTransition {
  switch (action.type) {
    case "open":
      return showChat(
        projectTaskTabList([...state.tabs, action.numId], action.numId),
        action.numId,
        false,
      );
    case "openFromTasksList":
      return showChat(
        projectTaskTabList([...state.tabs, action.numId], action.numId),
        action.numId,
        false,
        state.panelTab,
      );
    case "select":
      if (action.numId === state.selected) {
        return { kind: "none" };
      }
      return showChat([...state.tabs], action.numId, false);
    case "close": {
      const next = closeProjectTaskTab(
        state.tabs,
        state.selected,
        action.numId,
      );
      if (next.selected === state.selected) {
        return { kind: "store", tabs: next.tabs };
      }
      return showChat(next.tabs, next.selected, true);
    }
  }
}

const COORDINATOR_HIDDEN_TABS: ReadonlySet<string> = new Set([
  "preview",
  "browser",
  "review",
  "computer",
  "editor",
  "files",
]);

export function isCoordinatorHiddenTab(tab: string): boolean {
  return COORDINATOR_HIDDEN_TABS.has(tab);
}

export type ProjectPanelTask<Task> =
  | { kind: "none" }
  | { kind: "loading" }
  | { kind: "loaded"; task: Task };

export type ProjectPanelLeadingTab =
  | "tasks"
  | typeof PROJECT_DETAILS_TAB
  | "replies"
  | typeof PROJECT_PREVIEW_PANEL_TAB
  | ProjectTaskTab;

export function projectPanelTabs<
  Task extends { sandboxStatus?: string; prUrl?: string },
>(
  task: ProjectPanelTask<Task>,
  panelTab: ProjectSandboxTab,
): { active: ProjectSandboxTab; leading: ProjectPanelLeadingTab[] } {
  switch (task.kind) {
    case "none":
      return {
        active:
          isCoordinatorHiddenTab(panelTab) || isProjectTaskTab(panelTab)
            ? "tasks"
            : panelTab,
        leading: [
          "tasks",
          PROJECT_DETAILS_TAB,
          PROJECT_PREVIEW_PANEL_TAB,
          "replies",
        ],
      };
    case "loading":
      return { active: "tasks", leading: ["tasks"] };
    case "loaded": {
      const taskTabs = visibleProjectTaskTabs(task.task, panelTab);
      const keeps =
        panelTab === "tasks" ||
        (isProjectTaskTab(panelTab) && taskTabs.includes(panelTab));
      return {
        active: keeps ? panelTab : defaultProjectTaskTab(task.task),
        leading: ["tasks", ...taskTabs],
      };
    }
  }
}

function visibleProjectTaskTabs(
  task: { sandboxStatus?: string; prUrl?: string },
  open?: string,
): ProjectTaskTab[] {
  const running = task.sandboxStatus === "active";
  return PROJECT_TASK_TABS.filter((tab) => {
    if (tab === open) return true;
    if (tab === "task-review") return task.prUrl !== undefined;
    if (tab === "task-replies") return true;
    return running;
  });
}

export const PROJECT_TASK_OPEN_TAB = "task-review" satisfies ProjectTaskTab;

export const PROJECT_DETAILS_TAB = "details";
export const PROJECT_PREVIEW_PANEL_TAB = "project-preview";

export function projectEvaPanel(tab: ProjectSandboxTab): string {
  if (tab === "review") return "review/diffs/unified";
  if (tab === PROJECT_PREVIEW_PANEL_TAB) return PROJECT_PREVIEW_TAB;
  return tab;
}

export function projectEvaTabFromSegment(
  segment: string,
): ProjectSandboxTab | undefined {
  if (segment === PROJECT_PREVIEW_TAB) return PROJECT_PREVIEW_PANEL_TAB;
  return isProjectSandboxTab(segment) ? segment : undefined;
}

const TASK_TAB_PREFIX = "task-";

export function projectTaskPanelSegment(tab: string): string | undefined {
  if (tab === "tasks") return tab;
  return isProjectTaskTab(tab) && tab !== PROJECT_TASK_OPEN_TAB
    ? tab.slice(TASK_TAB_PREFIX.length)
    : undefined;
}

export function projectTaskPanelFromSegment(
  segment: string,
): "tasks" | ProjectTaskTab | undefined {
  if (segment === "tasks") return segment;
  const tab = segment.startsWith(TASK_TAB_PREFIX)
    ? segment
    : `${TASK_TAB_PREFIX}${segment}`;
  return isProjectTaskTab(tab) ? tab : undefined;
}

export function defaultProjectTaskTab(task: {
  sandboxStatus?: string;
  prUrl?: string;
}): ProjectSandboxTab {
  const tabs = visibleProjectTaskTabs(task).filter(
    (tab) => tab !== "task-replies",
  );
  if (tabs.includes("task-review")) return "task-review";
  return tabs[0] ?? PROJECT_DEFAULT_SANDBOX_TAB;
}

export type ProjectSandboxTab =
  | "tasks"
  | typeof PROJECT_DETAILS_TAB
  | "replies"
  | typeof ROUTINES_TAB
  | typeof PROJECT_PREVIEW_PANEL_TAB
  | ProjectTaskTab
  | TaskRouteSandboxTab;

export const PROJECT_DEFAULT_SANDBOX_TAB = "tasks" satisfies ProjectSandboxTab;

export function isProjectSandboxTab(value: string): value is ProjectSandboxTab {
  return (
    value === "tasks" ||
    value === PROJECT_DETAILS_TAB ||
    value === "replies" ||
    value === ROUTINES_TAB ||
    value === PROJECT_PREVIEW_PANEL_TAB ||
    isProjectTaskTab(value) ||
    isTaskRouteSandboxTab(value)
  );
}
