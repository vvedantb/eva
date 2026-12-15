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
