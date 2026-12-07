import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@vvedantb/ui";
import {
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
} from "@eva/shared/projectView";
import { SidebarOptionsTrigger } from "@/lib/components/sidebar/_components/SidebarOptionsTrigger";
import { useProjectsGrouping } from "@/lib/components/sidebar/useProjectsGrouping";
import { useProjectsSidebarSort } from "@/lib/components/sidebar/useProjectsSidebarSort";

/** Projects panel options: Sort apps (grouped by app), Sort projects, Group by. */
export function ProjectsSidebarOptionsMenu() {
  const [grouping, setGrouping] = useProjectsGrouping();
  const [sort, setSort] = useProjectsSidebarSort();
  return (
    <DropdownMenu>
      <SidebarOptionsTrigger />
      <DropdownMenuContent align="end" className="w-52">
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
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <IconLayoutList size={16} />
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
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
