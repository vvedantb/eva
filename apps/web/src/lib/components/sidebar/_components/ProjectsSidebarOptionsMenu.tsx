import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@vvedantb/ui";
import { IconLayoutList } from "@tabler/icons-react";
import {
  isProjectListGrouping,
  PROJECT_LIST_GROUPING_LABELS,
  PROJECT_LIST_GROUPINGS,
} from "@eva/shared/projectView";
import { SidebarOptionsTrigger } from "@/lib/components/sidebar/_components/SidebarOptionsTrigger";
import { useProjectsGrouping } from "@/lib/components/sidebar/useProjectsGrouping";

/** Projects panel options: Group by App or Stage. */
export function ProjectsSidebarOptionsMenu() {
  const [grouping, setGrouping] = useProjectsGrouping();
  return (
    <DropdownMenu>
      <SidebarOptionsTrigger />
      <DropdownMenuContent align="end" className="w-52">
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
