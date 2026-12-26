import { useState, type ComponentProps, type ReactNode } from "react";
import {
  Button,
  ButtonGroup,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vvedantb/ui";
import {
  IconChevronDown,
  IconFolder,
  IconPlus,
  IconSparkles,
} from "@tabler/icons-react";
import { NewAutomationPopover } from "@/lib/components/automations/NewAutomationPopover";
import { NewDocumentPopover } from "@/lib/components/docs/NewDocumentPopover";
import { useNewWork } from "@/lib/components/new-work/useNewWork";
import { NewProjectDialog } from "@/lib/components/projects/NewProjectDialog";
import { PinnedViewLink } from "@/lib/components/sidebar/_components/PinnedViewLink";
import { WorkViewLinks } from "@/lib/components/sidebar/_components/WorkViewLinks";
import type { PinnedSection } from "@/lib/components/sidebar/sidebarPanelState";

/**
 * The New button of the Work, Documents and Automations panels, and the page
 * buttons under it (Board and Timeline, Automations Hub), kept outside the
 * scroll area so they stay in view while the list scrolls.
 */
export function SidebarPanelPinned({
  section,
  pathname,
  onNavigate,
}: {
  section: PinnedSection;
  pathname: string;
  onNavigate: () => void;
}) {
  return (
    <div className="space-y-1 px-2 pb-1 pt-2.5">
      {section === "work" ? (
        <>
          <NewWorkButton onNavigate={onNavigate} />
          <WorkViewLinks pathname={pathname} onNavigate={onNavigate} />
        </>
      ) : section === "documents" ? (
        <NewDocumentButton onNavigate={onNavigate} />
      ) : (
        <>
          <NewAutomationButton onNavigate={onNavigate} />
          <div className="flex items-center px-2 pb-1">
            <PinnedViewLink
              to="/automations"
              label="Automations Hub"
              icon={IconSparkles}
              isActive={pathname === "/automations"}
              onClick={onNavigate}
            />
          </div>
        </>
      )}
    </div>
  );
}

function NewWorkButton({ onNavigate }: { onNavigate: () => void }) {
  const newWork = useNewWork();
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  return (
    <SidebarNewButtonSlot>
      <ButtonGroup className="w-full">
        <Button
          size="sm"
          className="min-w-0 flex-1"
          onClick={() => {
            newWork.open();
            onNavigate();
          }}
        >
          <IconPlus size={16} />
          New session
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" className="px-2.5" aria-label="More ways to start">
              <IconChevronDown size={14} aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setIsCreatingProject(true)}>
              <IconFolder size={16} />
              New project
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </ButtonGroup>
      {isCreatingProject ? (
        <NewProjectDialog onClose={() => setIsCreatingProject(false)} />
      ) : null}
    </SidebarNewButtonSlot>
  );
}

function NewDocumentButton({ onNavigate }: { onNavigate: () => void }) {
  return (
    <SidebarNewButtonSlot>
      <NewDocumentPopover onNavigate={onNavigate}>
        <NewButton />
      </NewDocumentPopover>
    </SidebarNewButtonSlot>
  );
}

function NewAutomationButton({ onNavigate }: { onNavigate: () => void }) {
  return (
    <SidebarNewButtonSlot>
      <NewAutomationPopover onNavigate={onNavigate}>
        <NewButton />
      </NewAutomationPopover>
    </SidebarNewButtonSlot>
  );
}

function SidebarNewButtonSlot({ children }: { children: ReactNode }) {
  return <div className="px-2 pb-1">{children}</div>;
}

function NewButton(props: ComponentProps<typeof Button>) {
  return (
    <Button size="sm" className="w-full" {...props}>
      <IconPlus size={16} />
      New
    </Button>
  );
}
