import type { Id } from "@eva/backend";
import { Button, SettingsField, SettingsSection } from "@vvedantb/ui";
import { RepoLabelPopover } from "@/lib/components/RepoLabelPopover";
import { useRenamePopover } from "@/lib/components/rename/RenamePopover";
import { appLeafName, repoDisplayLabel } from "@/lib/utils/repoGrouping";

type NamedApp = {
  _id: Id<"githubRepos">;
  owner: string;
  name: string;
  rootDirectory?: string;
  label?: string;
};

export function AppNameSection({ app }: { app: NamedApp }) {
  const rename = useRenamePopover();
  return (
    <SettingsSection title="Name">
      <SettingsField label={repoDisplayLabel(app)}>
        <RepoLabelPopover
          rename={rename}
          repoId={app._id}
          label={app.label}
          fallbackName={appLeafName(app)}
        >
          <Button
            size="sm"
            variant="secondary"
            className="w-fit"
            onClick={rename.show}
          >
            Rename
          </Button>
        </RepoLabelPopover>
      </SettingsField>
    </SettingsSection>
  );
}
