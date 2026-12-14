import { PROJECT_ROUTINES_TAB } from "@eva/shared/projectView";
import {
  isTaskRouteSandboxTab,
  type TaskRouteSandboxTab,
} from "@/lib/search-params";

const PROJECT_TASK_TABS = [
  "task-preview",
  "task-browser",
  "task-review",
  "task-files",
  "task-agents",
] as const;
export type ProjectTaskTab = (typeof PROJECT_TASK_TABS)[number];

export function isProjectTaskTab(value: string): value is ProjectTaskTab {
  return PROJECT_TASK_TABS.some((tab) => tab === value);
}

/** The most task tabs a project's chat column holds; a 6th closes the oldest. */
export const MAX_PROJECT_TASK_TABS = 5;

/**
 * The project's task tabs, in order: `?tasks=` plus the selected task (the
 * path, `/projects/P/T`) when it is not in the list.
 * Repeats go; past the limit the oldest tabs close, never the selected one.
 */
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

/**
 * The open task tabs as the URL keeps them (`?tasks=`): the selected task
 * leaves the list when it is last, as `projectTaskTabList` adds it back there.
 */
export function projectTaskTabsInUrl(
  list: ReadonlyArray<number>,
  selected: number | null,
): number[] {
  return list.at(-1) === selected ? list.slice(0, -1) : [...list];
}

/** `projectTaskTabsInUrl` as a router search value: `903`, `903,907` or absent. */
export function projectTaskTabsSearchValue(
  list: ReadonlyArray<number>,
  selected: number | null,
) {
  const kept = projectTaskTabsInUrl(list, selected);
  if (kept.length === 0) return undefined;
  return kept.length === 1 ? kept[0] : kept.join(",");
}

/**
 * The selected task's tabs that have content: Preview, Browser and Files while
 * its sandbox runs; Review once it has a PR. Files also shows while a file
 * link opened it (`open`), and Agents only then, as Replies shows only while a
 * thread is open. A task is its chat, so a task with none has no tabs.
 */
export function visibleProjectTaskTabs(
  task: { sandboxStatus?: string; prUrl?: string },
  open?: string,
): ProjectTaskTab[] {
  const running = task.sandboxStatus === "active";
  return PROJECT_TASK_TABS.filter((tab) => {
    if (tab === open) return true;
    if (tab === "task-review") return task.prUrl !== undefined;
    if (tab === "task-agents") return false;
    return running;
  });
}

/**
 * The panel path a task opens on: its Review tab, which the panel reads as the
 * task's default (`defaultProjectTaskTab`) when the task has no PR. A selected
 * task on `tasks` shows the project's Tasks list.
 */
export const PROJECT_TASK_OPEN_TAB = "task-review" satisfies ProjectTaskTab;

/**
 * The panel tab a task URL names after the task (`/projects/P/T/<tab>`): the
 * project's Tasks list or one of the task's tabs. Undefined for the task's
 * open tab (`PROJECT_TASK_OPEN_TAB`) and every other tab, which the bare task
 * URL shows.
 */
export function projectTaskPanelPathTab(
  tab: string,
): "tasks" | ProjectTaskTab | undefined {
  if (tab === "tasks") return tab;
  return isProjectTaskTab(tab) && tab !== PROJECT_TASK_OPEN_TAB
    ? tab
    : undefined;
}

/**
 * The panel tab a selected task shows when the URL names none of its tabs:
 * Review once it has a PR, else Preview while its sandbox runs, else the
 * project's Tasks (a task with no tabs; an old `task-details` link).
 */
export function defaultProjectTaskTab(task: {
  sandboxStatus?: string;
  prUrl?: string;
}): ProjectSandboxTab {
  const tabs = visibleProjectTaskTabs(task);
  if (tabs.includes("task-review")) return "task-review";
  return tabs[0] ?? PROJECT_DEFAULT_SANDBOX_TAB;
}

/**
 * The panel's tabs: the coordinator's (the project's Tasks first, then the
 * sandbox tabs every owner shares; Tasks is project-only, so it is not a
 * `SandboxTab`) and the selected task tab's. Replies (an open reply thread,
 * `?thread=`) shows only while a thread is open.
 */
export type ProjectSandboxTab =
  | "tasks"
  | "replies"
  | typeof PROJECT_ROUTINES_TAB
  | ProjectTaskTab
  | TaskRouteSandboxTab;

/** The coordinator's default tab: the project opens on its tasks. */
export const PROJECT_DEFAULT_SANDBOX_TAB = "tasks" satisfies ProjectSandboxTab;

export function isProjectSandboxTab(value: string): value is ProjectSandboxTab {
  return (
    value === "tasks" ||
    value === "replies" ||
    value === PROJECT_ROUTINES_TAB ||
    isProjectTaskTab(value) ||
    isTaskRouteSandboxTab(value)
  );
}
