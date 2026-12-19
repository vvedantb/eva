import { Button } from "@vvedantb/ui";
import { IconPlus } from "@tabler/icons-react";
import { useNewWork } from "@/lib/components/new-work/useNewWork";

/** Pinned above the Sessions panel's scroll area so its edge fade never dims it. */
export function SessionsNewButton({ onNavigate }: { onNavigate: () => void }) {
  const newWork = useNewWork();
  return (
    <div className="px-4 pt-2.5">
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
