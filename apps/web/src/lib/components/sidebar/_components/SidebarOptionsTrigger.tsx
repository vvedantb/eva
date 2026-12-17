import {
  Button,
  DropdownMenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@vvedantb/ui";
import { IconAdjustmentsHorizontal } from "@tabler/icons-react";

/** The sliders button that opens a sidebar panel's options menu. */
export function SidebarOptionsTrigger() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <DropdownMenuTrigger asChild>
          <Button
            shape="rounded"
            size="icon-sm"
            variant="ghost"
            className="h-8 w-8 shrink-0 text-muted-foreground"
            aria-label="Sidebar options"
          >
            <IconAdjustmentsHorizontal size={16} />
          </Button>
        </DropdownMenuTrigger>
      </TooltipTrigger>
      <TooltipContent>Sidebar options</TooltipContent>
    </Tooltip>
  );
}
