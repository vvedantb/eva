import {
  TASK_STATUSES,
  priorityCompare,
  statusWorkflowOrder,
  type DisplayTaskStatus,
  type Priority,
  type TaskStatus,
} from "./taskMeta";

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

export interface QuickTaskListFilters {
  q: string;
  user: string;
  tags: string[];
  statuses: DisplayTaskStatus[];
  timeRange: QuickTaskTimeRange;
  sortField: QuickTaskSortField;
  sortDir: QuickTaskSortDir;
}

export type QuickTaskFilterKey = "user" | "statuses" | "tags" | "timeRange";

export const QUICK_TASK_FILTER_DEFAULTS: Readonly<Pick<QuickTaskListFilters, QuickTaskFilterKey>> = {
  user: "all",
  tags: [],
  statuses: [...TASK_STATUSES],
  timeRange: "all",
};

export const QUICK_TASK_SORT_DEFAULTS: Readonly<Pick<QuickTaskListFilters, "sortField" | "sortDir">> = {
  sortField: "updated",
  sortDir: "desc",
};

export const QUICK_TASK_LIST_DEFAULTS: Readonly<QuickTaskListFilters> = {
  q: "",
  ...QUICK_TASK_FILTER_DEFAULTS,
  ...QUICK_TASK_SORT_DEFAULTS,
};

export type FilterableQuickTask = {
  title: string;
  description?: string;
  workStatus: TaskStatus;
  projectId?: string;
  createdBy?: string;
  tags?: string[];
  priority?: Priority;
  _creationTime: number;
  createdAt?: number;
  updatedAt?: number;
  lastRunStartedAt?: number;
};

/** When a piece of work was created: `createdAt`, else its row's creation time. */
export function workCreatedAt(task: Pick<FilterableQuickTask, "_creationTime" | "createdAt">): number {
  return task.createdAt ?? task._creationTime;
}

/** When a piece of work last changed: `updatedAt`, else its row's creation time. */
export function workUpdatedAt(task: Pick<FilterableQuickTask, "_creationTime" | "updatedAt">): number {
  return task.updatedAt ?? task._creationTime;
}

export type QuickTaskQueryFilters = Omit<QuickTaskListFilters, "statuses">;

export function quickTaskQueryFilters(filters: QuickTaskListFilters): QuickTaskQueryFilters {
  return {
    q: filters.q,
    user: filters.user,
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

export function quickTaskMatchesSearch(task: Pick<FilterableQuickTask, "title" | "description">, q: string): boolean {
  const query = q.trim().toLowerCase();
  return !query || task.title.toLowerCase().includes(query) || task.description?.toLowerCase().includes(query) === true;
}

export function quickTaskMatches(task: FilterableQuickTask, filters: Omit<QuickTaskListFilters, "sortField" | "sortDir">, now = Date.now()): boolean {
  if (!quickTaskMatchesSearch(task, filters.q)) return false;
  if (filters.user !== "all" && task.createdBy !== filters.user) return false;
  if (task.workStatus === "draft" || !filters.statuses.some((status) => status === task.workStatus)) return false;
  if (filters.tags.length > 0 && !task.tags?.some((tag) => filters.tags.includes(tag))) return false;
  return filters.timeRange === "all" || workCreatedAt(task) >= now - TIME_RANGE_MS[filters.timeRange];
}

export function applyQuickTaskFilters<T extends FilterableQuickTask>(
  tasks: readonly T[],
  filters: QuickTaskListFilters,
  now = Date.now(),
): T[] {
  const shown = tasks.filter((task) => quickTaskMatches(task, filters, now));
  return shown.sort((a, b) => {
    let cmp = 0;
    if (filters.sortField === "status") {
      cmp = statusWorkflowOrder(a.workStatus) - statusWorkflowOrder(b.workStatus);
      if (cmp === 0) return workUpdatedAt(b) - workUpdatedAt(a);
    } else if (filters.sortField === "lastRun") {
      cmp = (a.lastRunStartedAt ?? workCreatedAt(a)) - (b.lastRunStartedAt ?? workCreatedAt(b));
    } else if (filters.sortField === "updated") {
      cmp = workUpdatedAt(a) - workUpdatedAt(b);
    } else if (filters.sortField === "created") {
      cmp = workCreatedAt(a) - workCreatedAt(b);
    } else if (filters.sortField === "title") {
      cmp = a.title.localeCompare(b.title);
    } else {
      cmp = priorityCompare(a.priority, b.priority);
    }
    return filters.sortDir === "asc" ? cmp : -cmp;
  });
}

export function quickTaskTodoDrafts<T extends FilterableQuickTask>(
  drafts: readonly T[],
  filters: QuickTaskListFilters,
  now = Date.now(),
): T[] {
  if (!filters.statuses.includes("todo")) return [];
  const asTodo = drafts.filter((draft) => draft.projectId === undefined).map((draft) => ({ ...draft, workStatus: "todo" as const, draft }));
  return applyQuickTaskFilters(asTodo, filters, now).map((row) => row.draft);
}

export function hasActiveQuickTaskFilters(filters: QuickTaskListFilters): boolean {
  return activeQuickTaskFilterKeys(filters).length > 0;
}

export function activeQuickTaskFilterKeys(filters: QuickTaskListFilters): QuickTaskFilterKey[] {
  const keys: QuickTaskFilterKey[] = [];
  if (filters.user !== QUICK_TASK_FILTER_DEFAULTS.user) keys.push("user");
  if (filters.statuses.length !== TASK_STATUSES.length) keys.push("statuses");
  if (filters.tags.length > 0) keys.push("tags");
  if (filters.timeRange !== QUICK_TASK_FILTER_DEFAULTS.timeRange) keys.push("timeRange");
  return keys;
}

export function clearedQuickTaskFilter(key: QuickTaskFilterKey): Partial<QuickTaskListFilters> {
  switch (key) {
    case "user":
      return { user: QUICK_TASK_FILTER_DEFAULTS.user };
    case "statuses":
      return { statuses: [...TASK_STATUSES] };
    case "tags":
      return { tags: [] };
    case "timeRange":
      return { timeRange: QUICK_TASK_FILTER_DEFAULTS.timeRange };
  }
}

export function clearedQuickTaskFilters(): Pick<QuickTaskListFilters, QuickTaskFilterKey> {
  return { ...QUICK_TASK_FILTER_DEFAULTS, tags: [], statuses: [...TASK_STATUSES] };
}

export type QuickTaskFilterChip = { key: QuickTaskFilterKey; text: string; person?: string };

export function quickTaskFilterChips(
  filters: QuickTaskListFilters,
  names: { user: (id: string) => string | undefined },
): QuickTaskFilterChip[] {
  return activeQuickTaskFilterKeys(filters).map((key): QuickTaskFilterChip => {
    switch (key) {
      case "user":
        return { key, text: "Created by: ", person: names.user(filters.user) ?? "User" };
      case "statuses":
        return { key, text: `${filters.statuses.length} Status${filters.statuses.length !== 1 ? "es" : ""}` };
      case "tags":
        return { key, text: `${filters.tags.length} Tag${filters.tags.length !== 1 ? "s" : ""}` };
      case "timeRange":
        return { key, text: QUICK_TASK_TIME_RANGE_LABELS[filters.timeRange] };
    }
  });
}

export function toggleQuickTaskStatus(statuses: readonly DisplayTaskStatus[], status: DisplayTaskStatus): DisplayTaskStatus[] {
  if (!statuses.includes(status)) return [...statuses, status];
  return statuses.length === 1 ? [...statuses] : statuses.filter((entry) => entry !== status);
}

export function runAllPlan<T extends { workStatus: TaskStatus; createdBy?: string }>(
  tasks: readonly T[],
  userId: string | undefined,
): { owned: T[]; skippedCount: number } {
  const todo = tasks.filter((task) => task.workStatus === "todo");
  const owned = todo.filter((task) => userId !== undefined && task.createdBy === userId);
  return { owned, skippedCount: todo.length - owned.length };
}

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
