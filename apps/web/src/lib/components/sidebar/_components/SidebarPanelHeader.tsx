import { m } from "motion/react";
import { IconX } from "@tabler/icons-react";
import { cn, Button, tokenTransition } from "@vvedantb/ui";
import { AutomationsSidebarOptionsMenu } from "@/lib/components/sidebar/_components/AutomationsSidebarOptionsMenu";
import { ProjectsSidebarOptionsMenu } from "@/lib/components/sidebar/_components/ProjectsSidebarOptionsMenu";
import { SidebarPinButton } from "@/lib/components/sidebar/_components/SidebarPinButton";
import { SessionsSidebarOptionsMenu } from "@/lib/components/sidebar/_components/SessionsSidebarOptionsMenu";
import {
  getFlatPanelTitle,
  type SidebarPanelFlags,
} from "@/lib/components/sidebar/sidebarPanelState";

interface SidebarPanelHeaderProps {
  panelKey: string;
  flags: SidebarPanelFlags;
  onClose: () => void;
}

/** Title row of the secondary panel: the list's title and its actions. */
export function SidebarPanelHeader({
  panelKey,
  flags,
  onClose,
}: SidebarPanelHeaderProps) {
  return (
    <div className="relative flex items-center overflow-hidden px-2 pt-3">
      <m.div
        key={`${panelKey}-header`}
        className="relative z-10 flex h-11 w-full items-center px-2"
        initial={{ opacity: 0, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        transition={tokenTransition.base}
      >
        <FlatPanelHeaderContent flags={flags} onClose={onClose} />
      </m.div>
    </div>
  );
}

function FlatPanelHeaderContent({
  flags,
  onClose,
}: {
  flags: SidebarPanelFlags;
  onClose: () => void;
}) {
  return (
    <>
      <span
        className={cn(
          "min-w-0 flex-1 truncate text-base font-semibold tracking-[-0.02em] text-sidebar-primary",
          flags.showGlobalSessionsPanel ? "pl-0.5" : "pl-2",
        )}
      >
        {getFlatPanelTitle(flags)}
      </span>
      <div className="flex shrink-0 items-center gap-0.5">
        {flags.showGlobalSessionsPanel ? <SessionsSidebarOptionsMenu /> : null}
        {flags.showGlobalProjectsPanel ? <ProjectsSidebarOptionsMenu /> : null}
        {flags.showGlobalAutomationsPanel ? (
          <AutomationsSidebarOptionsMenu />
        ) : null}
        <SidebarPinButton />
        <Button
          shape="rounded"
          size="icon-sm"
          variant="ghost"
          className="motion-press h-8 w-8 shrink-0 md:hidden hover:scale-[1.03] active:scale-[0.96]"
          onClick={onClose}
          aria-label="Close navigation"
        >
          <IconX size={16} className="text-muted-foreground" />
        </Button>
      </div>
    </>
  );
}
