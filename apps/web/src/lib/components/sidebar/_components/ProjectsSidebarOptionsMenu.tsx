import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@vvedantb/ui";
import {
  IconCategory,
  IconLayoutList,
  IconList,
  IconSortDescending,
} from "@tabler/icons-react";
import { APP_SORT_ORDERS } from "@eva/shared";
import {
  isProjectListGrouping,
  PROJECT_APP_SORT_LABELS,
  PROJECT_LIST_GROUPING_LABELS,
  PROJECT_LIST_GROUPINGS,
  PROJECT_LIST_SORT_LABELS,
  PROJECT_LIST_SORT_ORDERS,
  SHOW_ALL_PROJECTS_LABEL,
} from "@eva/shared/projectView";
import {
  isSessionLayout,
  SESSION_LAYOUT_LABELS,
  SESSION_LAYOUTS,
} from "@/lib/components/sidebar/_utils/sessionsSidebarSettings";
import { SidebarOptionsTrigger } from "@/lib/components/sidebar/_components/SidebarOptionsTrigger";
import { useProjectsGrouping } from "@/lib/components/sidebar/useProjectsGrouping";
import { useProjectsSidebarLayout } from "@/lib/components/sidebar/useProjectsSidebarLayout";
import { useProjectsSidebarSettings } from "@/lib/components/sidebar/useProjectsSidebarSettings";

/**
 * Projects panel options: View, Group by, Sort apps (grouped by app), Sort projects,
 * Show all projects.
 */
export function ProjectsSidebarOptionsMenu() {
  const [layout, setLayout] = useProjectsSidebarLayout();
  const [grouping, setGrouping] = useProjectsGrouping();
  const [sort, setSort] = useProjectsSidebarSettings();
  return (
    <DropdownMenu>
      <SidebarOptionsTrigger />
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <IconLayoutList size={16} />
            View
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup
              value={layout}
              onValueChange={(value) => {
                if (isSessionLayout(value)) setLayout(value);
              }}
            >
              {SESSION_LAYOUTS.map((option) => (
                <DropdownMenuRadioItem key={option} value={option}>
                  {SESSION_LAYOUT_LABELS[option]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <IconCategory size={16} />
            Group by
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup
              value={grouping}
              onValueChange={(value) => {
                if (isProjectListGrouping(value)) setGrouping(value);
              }}
            >
              {PROJECT_LIST_GROUPINGS.map((option) => (
                <DropdownMenuRadioItem key={option} value={option}>
                  {PROJECT_LIST_GROUPING_LABELS[option]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {grouping === "app" ? (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <IconSortDescending size={16} />
              Sort apps
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup
                value={sort.appSortOrder}
                onValueChange={(value) => {
                  const order = APP_SORT_ORDERS.find((o) => o === value);
                  if (order) setSort({ appSortOrder: order });
                }}
              >
                {APP_SORT_ORDERS.map((order) => (
                  <DropdownMenuRadioItem key={order} value={order}>
                    {PROJECT_APP_SORT_LABELS[order]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ) : null}
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <IconList size={16} />
            Sort projects
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup
              value={sort.projectSortOrder}
              onValueChange={(value) => {
                const order = PROJECT_LIST_SORT_ORDERS.find((o) => o === value);
                if (order) setSort({ projectSortOrder: order });
              }}
            >
              {PROJECT_LIST_SORT_ORDERS.map((order) => (
                <DropdownMenuRadioItem key={order} value={order}>
                  {PROJECT_LIST_SORT_LABELS[order]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuCheckboxItem
          checked={sort.showAll}
          onCheckedChange={(checked) => setSort({ showAll: checked === true })}
          onSelect={(e) => e.preventDefault()}
        >
          {SHOW_ALL_PROJECTS_LABEL}
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
