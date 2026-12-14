import {
  TASK_STATUSES,
  priorityCompare,
  statusWorkflowOrder,
  type DisplayTaskStatus,
  type Priority,
  type TaskStatus,
} from "./taskMeta";

/**
 * The most a quick-task column counts before it shows "99+"
 * (`countQuickTasks`). Counting means reading rows, so a column stops at
 * the first rows past this cap instead of reading every task.
 */
export const QUICK_TASK_COUNT_CAP = 99;

export const QUICK_TASK_SORT_FIELDS = ["status", "updated", "lastRun", "created", "title", "priority"] as const;
export type QuickTaskSortField = (typeof QUICK_TASK_SORT_FIELDS)[number];
export const QUICK_TASK_SORT_DIRS = ["asc", "desc"] as const;
export type QuickTaskSortDir = (typeof QUICK_TASK_SORT_DIRS)[number];

export const QUICK_TASK_SORT_FIELD_LABELS: Record<QuickTaskSortField, string> = {
  status: "Status",
  lastRun: "Last Run",
  updated: "Updated",
  created: "Created",
  title: "Title",
  priority: "Priority",
};

export const QUICK_TASK_TIME_RANGES = ["7d", "30d", "90d", "all"] as const;
export type QuickTaskTimeRange = (typeof QUICK_TASK_TIME_RANGES)[number];

export const QUICK_TASK_TIME_RANGE_LABELS: Record<QuickTaskTimeRange, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  all: "All time",
};

const DAY_MS = 24 * 60 * 60 * 1000;
const TIME_RANGE_MS: Record<Exclude<QuickTaskTimeRange, "all">, number> = {
  "7d": 7 * DAY_MS,
  "30d": 30 * DAY_MS,
  "90d": 90 * DAY_MS,
};

/**
 * What the list shows. `user` (the creator) is "all" or a user id; `assignee`
 * (the code reviewer) is "all", "unassigned" or a user id. Project tasks never
 * reach the list (`agentTasks.listQuickTaskPage`), so there is no project filter.
 */
export interface QuickTaskListFilters {
  q: string;
  user: string;
  assignee: string;
  tags: string[];
  statuses: DisplayTaskStatus[];
  timeRange: QuickTaskTimeRange;
  sortField: QuickTaskSortField;
  sortDir: QuickTaskSortDir;
}

export type QuickTaskFilterKey = "user" | "assignee" | "statuses" | "tags" | "timeRange";

/** The filters "no filters applied" means. Read-only: spread or copy before handing the arrays on. */
export const QUICK_TASK_FILTER_DEFAULTS: Readonly<Pick<QuickTaskListFilters, QuickTaskFilterKey>> = {
  user: "all",
  assignee: "all",
  tags: [],
  statuses: [...TASK_STATUSES],
  timeRange: "all",
};

/** Used when no sort is picked: both views show status already, so recency is the useful order. */
export const QUICK_TASK_SORT_DEFAULTS: Readonly<Pick<QuickTaskListFilters, "sortField" | "sortDir">> = {
  sortField: "updated",
  sortDir: "desc",
};

/** The list as it opens: no search, no filters, the default sort. */
export const QUICK_TASK_LIST_DEFAULTS: Readonly<QuickTaskListFilters> = {
  q: "",
  ...QUICK_TASK_FILTER_DEFAULTS,
  ...QUICK_TASK_SORT_DEFAULTS,
};

/** The task fields the filters and sorts read. */
export type FilterableQuickTask = {
  title: string;
  description?: string;
  status: TaskStatus;
  projectId?: string;
  createdBy?: string;
  assignedTo?: string;
  tags?: string[];
  priority?: Priority;
  createdAt: number;
  updatedAt: number;
  lastRunStartedAt?: number;
};

/** The filters the server applies to one status column: every list filter except the status set. */
export type QuickTaskQueryFilters = Omit<QuickTaskListFilters, "statuses">;

/** The list filters as the paged queries take them (`agentTasks.listQuickTaskPage`, `agentTasks.countQuickTasks`). */
export function quickTaskQueryFilters(filters: QuickTaskListFilters): QuickTaskQueryFilters {
  return {
    q: filters.q,
    user: filters.user,
    assignee: filters.assignee,
    tags: filters.tags,
    timeRange: filters.timeRange,
    sortField: filters.sortField,
    sortDir: filters.sortDir,
  };
}

const HOUR_MS = 60 * 60 * 1000;

/**
 * The `now` a paged query anchors the time range to. Queries cannot read the
 * clock, so the client passes it: rounded down to the hour, so the args (and
 * the subscription) stay the same within the hour, and 0 when no time range
 * applies.
 */
export function quickTaskQueryNow(timeRange: QuickTaskTimeRange, now = Date.now()): number {
  return timeRange === "all" ? 0 : Math.floor(now / HOUR_MS) * HOUR_MS;
}

/** Whether the search `q` finds this task: an empty search finds every task, else the title or description contains it, case-insensitive. */
export function quickTaskMatchesSearch(task: Pick<FilterableQuickTask, "title" | "description">, q: string): boolean {
  const query = q.trim().toLowerCase();
  return !query || task.title.toLowerCase().includes(query) || task.description?.toLowerCase().includes(query) === true;
}

/**
 * Whether the list shows this task: the search (`quickTaskMatchesSearch`),
 * then every filter; drafts never show. `now` anchors the time range.
 */
export function quickTaskMatches(task: FilterableQuickTask, filters: Omit<QuickTaskListFilters, "sortField" | "sortDir">, now = Date.now()): boolean {
  if (!quickTaskMatchesSearch(task, filters.q)) return false;
  if (filters.user !== "all" && task.createdBy !== filters.user) return false;
  if (filters.assignee === "unassigned" ? task.assignedTo !== undefined : filters.assignee !== "all" && task.assignedTo !== filters.assignee) {
    return false;
  }
  if (task.status === "draft" || !filters.statuses.some((status) => status === task.status)) return false;
  if (filters.tags.length > 0 && !task.tags?.some((tag) => filters.tags.includes(tag))) return false;
  return filters.timeRange === "all" || task.createdAt >= now - TIME_RANGE_MS[filters.timeRange];
}

/**
 * The tasks the list shows (`quickTaskMatches`), in its order. `now` anchors
 * the time range.
 */
export function applyQuickTaskFilters<T extends FilterableQuickTask>(
  tasks: readonly T[],
  filters: QuickTaskListFilters,
  now = Date.now(),
): T[] {
  const shown = tasks.filter((task) => quickTaskMatches(task, filters, now));
  return shown.sort((a, b) => {
    let cmp = 0;
    if (filters.sortField === "status") {
      cmp = statusWorkflowOrder(a.status) - statusWorkflowOrder(b.status);
      if (cmp === 0) return b.updatedAt - a.updatedAt;
    } else if (filters.sortField === "lastRun") {
      cmp = (a.lastRunStartedAt ?? a.createdAt) - (b.lastRunStartedAt ?? b.createdAt);
    } else if (filters.sortField === "updated") {
      cmp = a.updatedAt - b.updatedAt;
    } else if (filters.sortField === "created") {
      cmp = a.createdAt - b.createdAt;
    } else if (filters.sortField === "title") {
      cmp = a.title.localeCompare(b.title);
    } else {
      cmp = priorityCompare(a.priority, b.priority);
    }
    return filters.sortDir === "asc" ? cmp : -cmp;
  });
}

/**
 * The user's quick-task drafts the To Do group shows above its tasks: none
 * when To Do is filtered out, else the ones outside a project that every
 * filter keeps, in the list's sort order (a draft is filtered as if it were a
 * To Do task).
 */
export function quickTaskTodoDrafts<T extends FilterableQuickTask>(
  drafts: readonly T[],
  filters: QuickTaskListFilters,
  now = Date.now(),
): T[] {
  if (!filters.statuses.includes("todo")) return [];
  const asTodo = drafts.filter((draft) => draft.projectId === undefined).map((draft) => ({ ...draft, status: "todo" as const, draft }));
  return applyQuickTaskFilters(asTodo, filters, now).map((row) => row.draft);
}

/** A filter that differs from its default: the toolbar shows "Clear all filters". */
export function hasActiveQuickTaskFilters(filters: QuickTaskListFilters): boolean {
  return activeQuickTaskFilterKeys(filters).length > 0;
}

/** The filters that differ from their defaults, in the web chip order. */
export function activeQuickTaskFilterKeys(filters: QuickTaskListFilters): QuickTaskFilterKey[] {
  const keys: QuickTaskFilterKey[] = [];
  if (filters.user !== QUICK_TASK_FILTER_DEFAULTS.user) keys.push("user");
  if (filters.assignee !== QUICK_TASK_FILTER_DEFAULTS.assignee) keys.push("assignee");
  if (filters.statuses.length !== TASK_STATUSES.length) keys.push("statuses");
  if (filters.tags.length > 0) keys.push("tags");
  if (filters.timeRange !== QUICK_TASK_FILTER_DEFAULTS.timeRange) keys.push("timeRange");
  return keys;
}

/** The patch that clears one filter back to its default. */
export function clearedQuickTaskFilter(key: QuickTaskFilterKey): Partial<QuickTaskListFilters> {
  switch (key) {
    case "user":
      return { user: QUICK_TASK_FILTER_DEFAULTS.user };
    case "assignee":
      return { assignee: QUICK_TASK_FILTER_DEFAULTS.assignee };
    case "statuses":
      return { statuses: [...TASK_STATUSES] };
    case "tags":
      return { tags: [] };
    case "timeRange":
      return { timeRange: QUICK_TASK_FILTER_DEFAULTS.timeRange };
  }
}

/** Every filter back to its default (search and sort stay). */
export function clearedQuickTaskFilters(): Pick<QuickTaskListFilters, QuickTaskFilterKey> {
  return { ...QUICK_TASK_FILTER_DEFAULTS, tags: [], statuses: [...TASK_STATUSES] };
}

/**
 * One "Filtered by" chip: `text`, then `person` (a teammate's name, which the
 * web marks as personal data) when the filter names one.
 */
export type QuickTaskFilterChip = { key: QuickTaskFilterKey; text: string; person?: string };

/** The active filters as the web chips name them. */
export function quickTaskFilterChips(
  filters: QuickTaskListFilters,
  names: { user: (id: string) => string | undefined },
): QuickTaskFilterChip[] {
  return activeQuickTaskFilterKeys(filters).map((key): QuickTaskFilterChip => {
    switch (key) {
      case "user":
        return { key, text: "Created by: ", person: names.user(filters.user) ?? "User" };
      case "assignee":
        return filters.assignee === "unassigned"
          ? { key, text: "Code reviewer: Unassigned" }
          : { key, text: "Code reviewer: ", person: names.user(filters.assignee) ?? "Code Reviewer" };
      case "statuses":
        return { key, text: `${filters.statuses.length} Status${filters.statuses.length !== 1 ? "es" : ""}` };
      case "tags":
        return { key, text: `${filters.tags.length} Tag${filters.tags.length !== 1 ? "s" : ""}` };
      case "timeRange":
        return { key, text: QUICK_TASK_TIME_RANGE_LABELS[filters.timeRange] };
    }
  });
}

/**
 * Toggles one status in the Statuses filter. The last one stays: an empty
 * filter would hide every task.
 */
export function toggleQuickTaskStatus(statuses: readonly DisplayTaskStatus[], status: DisplayTaskStatus): DisplayTaskStatus[] {
  if (!statuses.includes(status)) return [...statuses, status];
  return statuses.length === 1 ? [...statuses] : statuses.filter((entry) => entry !== status);
}

/**
 * Run All on the To Do section: only a task's creator can run Eva on it, so
 * the user's own To Do tasks start and the rest are skipped. `start` is the
 * web `agentTasks.startExecution`; one failure does not stop the others.
 */
export function runAllPlan<T extends { status: TaskStatus; createdBy?: string }>(
  tasks: readonly T[],
  userId: string | undefined,
): { owned: T[]; skippedCount: number } {
  const todo = tasks.filter((task) => task.status === "todo");
  const owned = todo.filter((task) => userId !== undefined && task.createdBy === userId);
  return { owned, skippedCount: todo.length - owned.length };
}

/** Starts each task at once; resolves to how many failed to start. */
export async function startAll<T>(tasks: readonly T[], start: (task: T) => Promise<unknown>): Promise<number> {
  const started = await Promise.all(
    tasks.map((task) =>
      start(task).then(
        () => true,
        () => false,
      ),
    ),
  );
  return started.filter((ok) => !ok).length;
}
