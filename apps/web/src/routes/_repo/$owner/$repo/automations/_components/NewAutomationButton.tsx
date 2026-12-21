import { Button } from "@vvedantb/ui";
import { IconPlus } from "@tabler/icons-react";
import { NewAutomationPopover } from "@/lib/components/automations/NewAutomationPopover";
import { useRepo } from "@/lib/contexts/RepoContext";

export function NewAutomationButton() {
  const { repoId } = useRepo();
  return (
    <NewAutomationPopover defaultAppId={repoId}>
      <Button size="sm">
        <IconPlus size={16} />
        New
      </Button>
    </NewAutomationPopover>
  );
}
