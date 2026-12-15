import { z } from "zod";

/** Quick task views in their toolbar order (the content slides by it). */
export const QUICK_TASK_VIEWS = ["kanban", "list"] as const;
export type QuickTaskView = (typeof QUICK_TASK_VIEWS)[number];

export interface QuickTaskLocalFilters {
  view: QuickTaskView;
}

export const QUICK_TASK_LOCAL_DEFAULTS: QuickTaskLocalFilters = {
  view: "kanban",
};

/** The `useLocalStorage` key `useQuickTaskFilters` saves the view under. */
export const QUICK_TASK_FILTERS_STORAGE_KEY = "quick-task-filters-v2";

const storedLocalFilters = z.object({ view: z.enum(QUICK_TASK_VIEWS) });

/**
 * The view `useQuickTaskFilters` saved, read outside React (the route loader
 * decides before the page draws). The default for a missing or unreadable
 * entry.
 */
export function readQuickTaskView(): QuickTaskView {
  const raw = window.localStorage.getItem(QUICK_TASK_FILTERS_STORAGE_KEY);
  if (raw === null) return QUICK_TASK_LOCAL_DEFAULTS.view;
  try {
    const stored = storedLocalFilters.safeParse(JSON.parse(raw));
    return stored.success ? stored.data.view : QUICK_TASK_LOCAL_DEFAULTS.view;
  } catch {
    return QUICK_TASK_LOCAL_DEFAULTS.view;
  }
}
