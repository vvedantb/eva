import { useState } from "react";
import type { Id } from "@eva/backend";
import { Button, SettingsField, SettingsSection } from "@vvedantb/ui";
import { RepoLabelDialog } from "@/lib/components/RepoLabelDialog";
import { appLeafName, repoDisplayLabel } from "@/lib/utils/repoGrouping";

type NamedApp = {
  _id: Id<"githubRepos">;
  owner: string;
  name: string;
  rootDirectory?: string;
  label?: string;
};

/** The app's display name, renamed here now that the rail has no app icons. */
export function AppNameSection({ app }: { app: NamedApp }) {
  const [renameOpen, setRenameOpen] = useState(false);
  return (
    <SettingsSection title="Name">
      <SettingsField label={repoDisplayLabel(app)}>
        <Button
          size="sm"
          variant="secondary"
          className="w-fit"
          onClick={() => setRenameOpen(true)}
        >
          Rename
        </Button>
      </SettingsField>
      <RepoLabelDialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        repoId={app._id}
        label={app.label}
        fallbackName={appLeafName(app)}
      />
    </SettingsSection>
  );
}
