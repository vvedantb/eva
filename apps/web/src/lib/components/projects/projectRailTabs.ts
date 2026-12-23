import { PROJECT_FIXED_TAB_LABEL } from "@eva/shared/projectView";
import { IconAdjustmentsHorizontal, IconChecklist } from "@tabler/icons-react";
import type { SandboxTabDescriptor } from "@/routes/_repo/$owner/$repo/sessions/_components/SandboxTabTrigger";
import { PROJECT_DETAILS_TAB } from "./projectSandboxTabs";

export const PROJECT_DETAILS_RAIL_TAB: SandboxTabDescriptor = {
  value: PROJECT_DETAILS_TAB,
  label: PROJECT_FIXED_TAB_LABEL.overview,
  icon: { kind: "component", Icon: IconAdjustmentsHorizontal },
};

export function projectTasksRailTab(
  needsYouCount: number,
): SandboxTabDescriptor {
  return {
    value: "tasks",
    label: "Tasks",
    icon: { kind: "component", Icon: IconChecklist },
    count: needsYouCount > 0 ? needsYouCount : undefined,
    indicatorLabel:
      needsYouCount > 0
        ? `${needsYouCount} ${needsYouCount === 1 ? "task needs" : "tasks need"} you`
        : undefined,
  };
}
