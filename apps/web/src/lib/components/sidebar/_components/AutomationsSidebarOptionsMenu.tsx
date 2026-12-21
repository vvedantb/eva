import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@vvedantb/ui";
import { IconList } from "@tabler/icons-react";
import {
  AUTOMATION_SORT_LABELS,
  AUTOMATION_SORT_ORDERS,
  isAutomationSortOrder,
} from "@/lib/components/sidebar/_utils/automationsSidebarSettings";
import { SidebarOptionsTrigger } from "@/lib/components/sidebar/_components/SidebarOptionsTrigger";
import { useAutomationsSidebarSettings } from "@/lib/components/sidebar/useAutomationsSidebarSettings";

export function AutomationsSidebarOptionsMenu() {
  const { settings, setAutomationSortOrder } = useAutomationsSidebarSettings();

  return (
    <DropdownMenu>
      <SidebarOptionsTrigger />
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <IconList size={16} />
            Sort automations
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup
              value={settings.automationSortOrder}
              onValueChange={(value) => {
                if (isAutomationSortOrder(value)) setAutomationSortOrder(value);
              }}
            >
              {AUTOMATION_SORT_ORDERS.map((order) => (
                <DropdownMenuRadioItem key={order} value={order}>
                  {AUTOMATION_SORT_LABELS[order]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
