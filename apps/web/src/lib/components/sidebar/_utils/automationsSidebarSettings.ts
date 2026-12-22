export const AUTOMATIONS_SIDEBAR_SETTINGS_KEY =
  "eva:automations-sidebar-settings:v1";

export const AUTOMATION_SORT_ORDERS = ["created_at", "updated_at"] as const;
export type AutomationSortOrder = (typeof AUTOMATION_SORT_ORDERS)[number];

export const AUTOMATION_SORT_LABELS: Record<AutomationSortOrder, string> = {
  created_at: "Created at",
  updated_at: "Last activity",
};

export interface AutomationsSidebarSettings {
  automationSortOrder: AutomationSortOrder;
}

export const DEFAULT_AUTOMATIONS_SIDEBAR_SETTINGS: AutomationsSidebarSettings =
  { automationSortOrder: "created_at" };

export function isAutomationSortOrder(
  value: string,
): value is AutomationSortOrder {
  for (const order of AUTOMATION_SORT_ORDERS) {
    if (order === value) return true;
  }
  return false;
}
