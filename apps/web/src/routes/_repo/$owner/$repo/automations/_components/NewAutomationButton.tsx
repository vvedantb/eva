import { useState } from "react";
import { Button } from "@vvedantb/ui";
import { IconPlus } from "@tabler/icons-react";
import { NewAutomationDialog } from "@/lib/components/automations/NewAutomationDialog";
import { useRepo } from "@/lib/contexts/RepoContext";

export function NewAutomationButton() {
  const { repoId } = useRepo();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <IconPlus size={16} />
        New
      </Button>
      {open ? (
        <NewAutomationDialog
          defaultAppId={repoId}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
