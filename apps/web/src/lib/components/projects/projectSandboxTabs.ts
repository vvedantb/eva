import { PROJECT_PREVIEW_TAB } from "@eva/shared/projectPreview";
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
  "task-replies",
] as const;
export type ProjectTaskTab = (typeof PROJECT_TASK_TABS)[number];

export function isProjectTaskTab(value: string): value is ProjectTaskTab {
  return PROJECT_TASK_TABS.some((tab) => tab === value);
}

/** The most task tabs a project's chat column holds; a 6th closes the oldest. */
export const MAX_PROJECT_TASK_TABS = 5;

/**
 * The project's task tabs, in order: the stored open tabs
 * (`useProjectOpenTaskTabs`) plus the selected task (the path,
 * `/projects/P/T`) when it is not in the list.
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
 * The task tabs after `closed` closes, and the tab to show then: the same one
 * when a background tab closed, else the closed tab's left neighbour, else its
 * right one, else Eva (`null`).
 */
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

/**
 * The selected task's tabs that have content: Preview, Browser and Files while
 * its sandbox runs; Review once it has a PR; Replies always. Files also shows
 * while a file link opened it (`open`), and Agents only then.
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
    if (tab === "task-replies") return true;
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
 * The coordinator panel's Preview tab: the project branch's own preview
 * (`ProjectPreviewTab`), not the coordinator sandbox's `preview` pane. Its
 * path segment is `preview` (`/projects/P/eva/preview`).
 */
export const PROJECT_PREVIEW_PANEL_TAB = "project-preview";

/**
 * The panel path under `/projects/P/eva/` for a coordinator tab: its own name,
 * `preview` for the project preview, and Review's unified diffs
 * (`review/diffs/unified`).
 */
export function projectEvaPanel(tab: ProjectSandboxTab): string {
  if (tab === "review") return "review/diffs/unified";
  if (tab === PROJECT_PREVIEW_PANEL_TAB) return PROJECT_PREVIEW_TAB;
  return tab;
}

/**
 * The coordinator tab a `/projects/P/eva/<segment>` path names
 * (`projectEvaPanel` reversed): `preview` is the project preview. Undefined
 * for a segment that names no project panel tab.
 */
export function projectEvaTabFromSegment(
  segment: string,
): ProjectSandboxTab | undefined {
  if (segment === PROJECT_PREVIEW_TAB) return PROJECT_PREVIEW_PANEL_TAB;
  return isProjectSandboxTab(segment) ? segment : undefined;
}

const TASK_TAB_PREFIX = "task-";

/**
 * The path segment a task URL names after the task (`/projects/P/T/<panel>`):
 * `tasks` (the project's Tasks list) or a task tab without its `task-` prefix
 * (`preview`, `files`, …). Undefined for the task's open tab
 * (`PROJECT_TASK_OPEN_TAB`) and every other tab, which the bare task URL shows.
 */
export function projectTaskPanelSegment(tab: string): string | undefined {
  if (tab === "tasks") return tab;
  return isProjectTaskTab(tab) && tab !== PROJECT_TASK_OPEN_TAB
    ? tab.slice(TASK_TAB_PREFIX.length)
    : undefined;
}

/**
 * The panel tab a task URL's segment names (`projectTaskPanelSegment`), or
 * undefined. An older `task-…` segment reads the same.
 */
export function projectTaskPanelFromSegment(
  segment: string,
): "tasks" | ProjectTaskTab | undefined {
  if (segment === "tasks") return segment;
  const tab = segment.startsWith(TASK_TAB_PREFIX)
    ? segment
    : `${TASK_TAB_PREFIX}${segment}`;
  return isProjectTaskTab(tab) ? tab : undefined;
}

/**
 * The panel tab a selected task shows when the URL names none of its tabs:
 * Review once it has a PR, else Preview while its sandbox runs, else the
 * project's Tasks (an idle task; an old `task-details` link).
 */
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

/**
 * The panel's tabs: the coordinator's (the project's Tasks first, its
 * Preview, then the sandbox tabs every owner shares; Tasks and the project
 * Preview are project-only, so they are not a `SandboxTab`) and the selected task tab's. Replies shows the open reply
 * thread (`?thread=`), else the chat's threads.
 */
export type ProjectSandboxTab =
  | "tasks"
  | "replies"
  | typeof PROJECT_ROUTINES_TAB
  | typeof PROJECT_PREVIEW_PANEL_TAB
  | ProjectTaskTab
  | TaskRouteSandboxTab;

/** The coordinator's default tab: the project opens on its tasks. */
export const PROJECT_DEFAULT_SANDBOX_TAB = "tasks" satisfies ProjectSandboxTab;

export function isProjectSandboxTab(value: string): value is ProjectSandboxTab {
  return (
    value === "tasks" ||
    value === "replies" ||
    value === PROJECT_ROUTINES_TAB ||
    value === PROJECT_PREVIEW_PANEL_TAB ||
    isProjectTaskTab(value) ||
    isTaskRouteSandboxTab(value)
  );
}
