import { useLocalStorage } from "usehooks-ts";
import {
  AUTOMATIONS_SIDEBAR_SETTINGS_KEY,
  DEFAULT_AUTOMATIONS_SIDEBAR_SETTINGS,
  isAutomationSortOrder,
  type AutomationSortOrder,
  type AutomationsSidebarSettings,
} from "./_utils/automationsSidebarSettings";

function parseSettings(
  raw: AutomationsSidebarSettings,
): AutomationsSidebarSettings {
  return {
    automationSortOrder:
      typeof raw.automationSortOrder === "string" &&
      isAutomationSortOrder(raw.automationSortOrder)
        ? raw.automationSortOrder
        : DEFAULT_AUTOMATIONS_SIDEBAR_SETTINGS.automationSortOrder,
  };
}

export function useAutomationsSidebarSettings() {
  const [raw, setRaw] = useLocalStorage<AutomationsSidebarSettings>(
    AUTOMATIONS_SIDEBAR_SETTINGS_KEY,
    DEFAULT_AUTOMATIONS_SIDEBAR_SETTINGS,
  );
  return {
    settings: parseSettings(raw),
    setAutomationSortOrder: (automationSortOrder: AutomationSortOrder) => {
      setRaw({ automationSortOrder });
    },
  };
}
