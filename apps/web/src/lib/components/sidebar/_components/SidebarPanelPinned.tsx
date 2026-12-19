import { Button } from "@vvedantb/ui";
import { IconPlus } from "@tabler/icons-react";
import type { RailViewSection } from "@eva/shared/railView";
import { useNewWork } from "@/lib/components/new-work/useNewWork";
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
      ) : null}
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
    <div className="px-2 pb-1">
      <Button
        size="sm"
        className="w-full"
        onClick={() => {
          newWork.open();
          onNavigate();
        }}
      >
        <IconPlus size={16} />
        New
      </Button>
    </div>
  );
}
