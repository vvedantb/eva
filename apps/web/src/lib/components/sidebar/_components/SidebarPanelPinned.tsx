import { useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@vvedantb/ui";
import { IconPlus } from "@tabler/icons-react";
import { NewAutomationPopover } from "@/lib/components/automations/NewAutomationPopover";
import { NewDocumentPopover } from "@/lib/components/docs/NewDocumentPopover";
import { useNewWork } from "@/lib/components/new-work/useNewWork";
import { NewProjectDialog } from "@/lib/components/projects/NewProjectDialog";
import { RailViewNav } from "@/lib/components/sidebar/_components/RailViewNav";
import type { PinnedSection } from "@/lib/components/sidebar/sidebarPanelState";

/**
 * The top of the Sessions, Projects, Documents and Automations panels ("New", and Board and
 * Timeline where the section has them), kept outside the scroll area so they
 * stay in view while the list scrolls.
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
      {section === "sessions" ? (
        <NewSessionButton onNavigate={onNavigate} />
      ) : section === "projects" ? (
        <NewProjectButton />
      ) : section === "documents" ? (
        <NewDocumentButton onNavigate={onNavigate} />
      ) : (
        <NewAutomationButton onNavigate={onNavigate} />
      )}
      {section === "documents" || section === "automations" ? null : (
        <RailViewNav
          section={section}
          pathname={pathname}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
}

function NewSessionButton({ onNavigate }: { onNavigate: () => void }) {
  const newWork = useNewWork();
  return (
    <SidebarNewButton
      onClick={() => {
        newWork.open();
        onNavigate();
      }}
    />
  );
}

function NewProjectButton() {
  const [isCreating, setIsCreating] = useState(false);
  return (
    <>
      <SidebarNewButton onClick={() => setIsCreating(true)} />
      {isCreating ? (
        <NewProjectDialog onClose={() => setIsCreating(false)} />
      ) : null}
    </>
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

function SidebarNewButton({ onClick }: { onClick: () => void }) {
  return (
    <SidebarNewButtonSlot>
      <NewButton onClick={onClick} />
    </SidebarNewButtonSlot>
  );
}

function SidebarNewButtonSlot({ children }: { children: ReactNode }) {
  return <div className="px-2 pb-1">{children}</div>;
}

/** Spreads its props so a popover trigger (`asChild`) can drive it. */
function NewButton(props: ComponentProps<typeof Button>) {
  return (
    <Button size="sm" className="w-full" {...props}>
      <IconPlus size={16} />
      New
    </Button>
  );
}
