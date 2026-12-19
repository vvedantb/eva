import type { ProjectStage } from "./projectStatus";
import {
  TASK_STATUSES,
  priorityCompare,
  type DisplayTaskStatus,
  type Priority,
  type TaskStatus,
} from "./taskMeta";

export const PROJECT_SORT_FIELDS = ["created", "title", "priority"] as const;
export type ProjectSortField = (typeof PROJECT_SORT_FIELDS)[number];
export type ProjectSortDir = "asc" | "desc";

export const PROJECT_SORT_FIELD_LABELS: Record<ProjectSortField, string> = {
  created: "Date Created",
  title: "Title",
  priority: "Priority",
};

export interface ProjectListFilters {
  q: string;
  hiddenPhases: ProjectStage[];
  sortField: ProjectSortField;
  sortDir: ProjectSortDir;
}

export const PROJECT_LIST_DEFAULTS: ProjectListFilters = {
  q: "",
  hiddenPhases: [],
  sortField: "created",
  sortDir: "desc",
};

export interface SearchableProject {
  title: string;
  rawInput?: string;
  description?: string;
  priority?: Priority;
  _creationTime: number;
}

export function searchProjects<T extends SearchableProject>(
  projects: readonly T[],
  q: string,
): T[] {
  const query = q.toLowerCase().trim();
  if (!query) return [...projects];
  return projects.filter(
    (project) =>
      project.title.toLowerCase().includes(query) ||
      (project.rawInput?.toLowerCase().includes(query) ?? false) ||
      (project.description?.toLowerCase().includes(query) ?? false),
  );
}

export function searchAndSortProjects<T extends SearchableProject>(
  projects: readonly T[],
  filters: Pick<ProjectListFilters, "q" | "sortField" | "sortDir">,
): T[] {
  return searchProjects(projects, filters.q).sort((a, b) => {
      const comparison =
        filters.sortField === "created"
          ? a._creationTime - b._creationTime
          : filters.sortField === "title"
            ? a.title.localeCompare(b.title)
            : priorityCompare(a.priority, b.priority);
      return filters.sortDir === "asc" ? comparison : -comparison;
    });
}

export function toggleHiddenProjectPhase<C extends string>(
  hiddenPhases: readonly C[],
  phase: C,
  allPhases: readonly C[],
): C[] {
  if (hiddenPhases.includes(phase))
    return hiddenPhases.filter((hidden) => hidden !== phase);
  const visibleCount = allPhases.filter(
    (candidate) => !hiddenPhases.includes(candidate),
  ).length;
  if (visibleCount <= 1) return [...hiddenPhases];
  return [...hiddenPhases, phase];
}

export type ProjectFilterKey = "phases" | "sortField" | "sortDir";

export function sameHiddenPhases<C extends string>(
  a: readonly C[],
  b: readonly C[],
): boolean {
  return a.length === b.length && a.every((phase) => b.includes(phase));
}

export function projectFilterChips<C extends string>(
  filters: Omit<ProjectListFilters, "hiddenPhases"> & {
    hiddenPhases: readonly C[];
  },
  allPhases: readonly C[],
  defaultHidden: readonly C[] = [],
): Array<{ key: ProjectFilterKey; label: string }> {
  const chips: Array<{ key: ProjectFilterKey; label: string }> = [];
  if (!sameHiddenPhases(filters.hiddenPhases, defaultHidden)) {
    const visible = allPhases.filter(
      (phase) => !filters.hiddenPhases.includes(phase),
    ).length;
    chips.push({
      key: "phases",
      label: `${visible} Phase${visible !== 1 ? "s" : ""}`,
    });
  }
  if (filters.sortField !== "created") {
    chips.push({
      key: "sortField",
      label: `Sort: ${PROJECT_SORT_FIELD_LABELS[filters.sortField]}`,
    });
  }
  if (filters.sortDir !== "desc")
    chips.push({ key: "sortDir", label: "Ascending" });
  return chips;
}

export type ClearedProjectFilters = Partial<
  Pick<ProjectListFilters, "sortField" | "sortDir">
> & {
  hiddenPhases?: [];
};

export function clearedProjectFilter(
  key: ProjectFilterKey,
): ClearedProjectFilters {
  switch (key) {
    case "phases":
      return { hiddenPhases: [] };
    case "sortField":
      return { sortField: "created" };
    case "sortDir":
      return { sortDir: "desc" };
  }
}

export function clearedProjectFilters(): ClearedProjectFilters {
  return { hiddenPhases: [], sortField: "created", sortDir: "desc" };
}

export interface SectionableProjectTask {
  status: TaskStatus;
  createdAt: number;
  lastRunStartedAt?: number;
}

export function projectTaskSections<T extends SectionableProjectTask>(
  tasks: readonly T[],
): Array<{ status: DisplayTaskStatus; tasks: T[]; defaultOpen: boolean }> {
  const lastRun = (task: T) => task.lastRunStartedAt ?? task.createdAt;
  return TASK_STATUSES.map((status) => {
    const matching = tasks.filter((task) => task.status === status);
    const sorted =
      status === "todo"
        ? matching
        : matching.sort((a, b) => lastRun(b) - lastRun(a));
    return {
      status,
      tasks: sorted,
      defaultOpen:
        sorted.length > 0 && status !== "done" && status !== "cancelled",
    };
  });
}

export type ProjectTaskProgress = Record<DisplayTaskStatus, number> & {
  total: number;
};

export function projectProgressSegments(
  progress: ProjectTaskProgress,
): Array<{ status: DisplayTaskStatus; ratio: number; offset: number }> {
  if (progress.total === 0) return [];
  const segments: Array<{
    status: DisplayTaskStatus;
    ratio: number;
    offset: number;
  }> = [];
  let offset = 0;
  for (const status of TASK_STATUSES) {
    const count = progress[status];
    if (count === 0) continue;
    const ratio = count / progress.total;
    segments.push({ status, ratio, offset });
    offset += ratio;
  }
  return segments;
}

export function newProjectSubmitBlocker(
  isLoading: boolean,
  prompt: string,
): string | undefined {
  if (isLoading) return "Creating project…";
  if (!prompt.trim()) return "Describe the project";
  return undefined;
}
