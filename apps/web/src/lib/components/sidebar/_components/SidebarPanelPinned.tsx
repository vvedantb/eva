import { useState } from "react";
import { Button } from "@vvedantb/ui";
import { IconPlus } from "@tabler/icons-react";
import type { RailViewSection } from "@eva/shared/railView";
import { useNewWork } from "@/lib/components/new-work/useNewWork";
import { NewProjectDialog } from "@/lib/components/projects/NewProjectDialog";
import { RailViewNav } from "@/lib/components/sidebar/_components/RailViewNav";

/**
 * The top of the Sessions and Projects panels ("New", Board, Timeline), kept
 * outside the scroll area so they stay in view while the list scrolls.
 */
export function SidebarPanelPinned({
  section,
  pathname,
  onNavigate,
}: {
  section: RailViewSection;
  pathname: string;
  onNavigate: () => void;
}) {
  return (
    <div className="space-y-1 px-2 pb-1 pt-2.5">
      {section === "sessions" ? (
        <NewSessionButton onNavigate={onNavigate} />
      ) : (
        <NewProjectButton />
      )}
      <RailViewNav
        section={section}
        pathname={pathname}
        onNavigate={onNavigate}
      />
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

function SidebarNewButton({ onClick }: { onClick: () => void }) {
  return (
    <div className="px-2 pb-1">
      <Button size="sm" className="w-full" onClick={onClick}>
        <IconPlus size={16} />
        New
      </Button>
    </div>
  );
}
