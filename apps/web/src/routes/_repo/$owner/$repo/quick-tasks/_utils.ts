import { usePerAppRows } from "@eva/shared/appFilter";
import { useLocalStorage } from "usehooks-ts";
import {
  useQuickTaskColumns as useSharedQuickTaskColumns,
  type QuickTaskColumns,
  type QuickTaskPageRow,
} from "@eva/shared/quickTaskColumns";
import { useQueryStates } from "nuqs";
import { z } from "zod";
import type { FunctionReturnType } from "convex/server";
import { api, type Id } from "@eva/backend";
import {
  QUICK_TASK_SORT_DEFAULTS,
  quickTaskTodoDrafts,
  type QuickTaskListFilters,
} from "@eva/shared";
import {
  searchParser,
  statusesParser,
  quickTaskSortDirParser,
  quickTaskSortFieldParser,
  quickTaskTimeRangeParser,
  quickTaskUserParser,
  quickTaskAssigneeParser,
  quickTaskTagsParser,
} from "@/lib/search-params";

/** Quick task views in their toolbar order (the content slides by it). */
export const QUICK_TASK_VIEWS = ["kanban", "list"] as const;
export type QuickTaskView = (typeof QUICK_TASK_VIEWS)[number];

interface QuickTaskFilters extends QuickTaskListFilters {
  view: QuickTaskView;
}

interface QuickTaskLocalFilters {
  view: QuickTaskView;
}

const LOCAL_DEFAULTS: QuickTaskLocalFilters = {
  view: "kanban",
};

const STORAGE_KEY = "quick-task-filters-v2";

const storedLocalFilters = z.object({ view: z.enum(QUICK_TASK_VIEWS) });

/**
 * The view `useQuickTaskFilters` saved, read outside React (the route loader
 * decides before the page draws). The default for a missing or unreadable
 * entry.
 */
export function readQuickTaskView(): QuickTaskView {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (raw === null) return LOCAL_DEFAULTS.view;
  try {
    const stored = storedLocalFilters.safeParse(JSON.parse(raw));
    return stored.success ? stored.data.view : LOCAL_DEFAULTS.view;
  } catch {
    return LOCAL_DEFAULTS.view;
  }
}

export function useQuickTaskFilters(): [
  QuickTaskFilters,
  (patch: Partial<QuickTaskFilters>) => void,
] {
  const [localFilters, setLocalFilters] =
    useLocalStorage<QuickTaskLocalFilters>(STORAGE_KEY, LOCAL_DEFAULTS);

  const [urlFilters, setUrlFilters] = useQueryStates({
    q: searchParser,
    user: quickTaskUserParser,
    assignee: quickTaskAssigneeParser,
    tags: quickTaskTagsParser,
    sortField: quickTaskSortFieldParser,
    sortDir: quickTaskSortDirParser,
    timeRange: quickTaskTimeRangeParser,
    statuses: statusesParser,
  });

  const merged = { ...LOCAL_DEFAULTS, ...localFilters };
  const local: QuickTaskLocalFilters = {
    view: merged.view === "list" ? "list" : "kanban",
  };
  const { sortField, sortDir, ...url } = urlFilters;
  const filters: QuickTaskFilters = {
    ...local,
    ...url,
    sortField: sortField ?? QUICK_TASK_SORT_DEFAULTS.sortField,
    sortDir: sortDir ?? QUICK_TASK_SORT_DEFAULTS.sortDir,
  };

  const setParams = (patch: Partial<QuickTaskFilters>) => {
    const { view, ...urlPatch } = patch;
    if (view !== undefined) {
      setLocalFilters((prev) => ({ ...prev, view }));
    }
    if (Object.keys(urlPatch).length > 0) {
      void setUrlFilters(urlPatch);
    }
  };

  return [filters, setParams];
}

export type QuickTask = QuickTaskPageRow;
export type { QuickTaskColumns };

/** The board's paged status columns under the page's filters (`useQuickTaskColumns` in `@eva/shared`). */
export function useQuickTaskColumns(
  repoIds: readonly Id<"githubRepos">[] | undefined,
): QuickTaskColumns {
  const [filters] = useQuickTaskFilters();
  return useSharedQuickTaskColumns(repoIds, filters);
}

/**
 * The current user's quick-task drafts the To Do group shows, under the
 * list's filters (`quickTaskTodoDrafts`). Shares the drafts query cache
 * with the page's `?draft=` modal.
 */
export function useQuickTaskTodoDrafts(repoIds: readonly Id<"githubRepos">[]) {
  const [filters] = useQuickTaskFilters();
  const drafts = usePerAppRows<
    FunctionReturnType<typeof api.agentTasks.listDrafts>[number]
  >(api.agentTasks.listDrafts, "quick-task-drafts", repoIds);
  return quickTaskTodoDrafts(drafts ?? [], filters);
}
