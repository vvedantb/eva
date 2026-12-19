import { useState } from "react";
import { useAction } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { readableServerError } from "@eva/shared";
import { Switch, SettingsToggleRow, toast } from "@vvedantb/ui";

export function AveRepoToggleRow({ repoId }: { repoId: Id<"githubRepos"> }) {
  const aveRepoId = useQuery(api.aveSettings.getAveRepo, {});
  const setAveRepo = useAction(api.aveSettingsNode.setAveRepo);
  const [saving, setSaving] = useState(false);

  const toggle = (nextOn: boolean) => {
    setSaving(true);
    setAveRepo({ repoId: nextOn ? repoId : null })
      .catch((error: Error) =>
        toast.error(
          readableServerError(error, "Couldn't change the Manager Ave repo"),
          { id: "ave-repo" },
        ),
      )
      .finally(() => setSaving(false));
  };

  return (
    <SettingsToggleRow
      title="Use for Manager Ave"
      action={
        <Switch
          checked={aveRepoId === repoId}
          disabled={aveRepoId === undefined || saving}
          onCheckedChange={toggle}
          aria-label="Use for Manager Ave"
        />
      }
    />
  );
}
