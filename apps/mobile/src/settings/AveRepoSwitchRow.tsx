import { api, type Id } from "@eva/backend";
import { readableServerError } from "@eva/shared";
import { toast } from "@vvedantb/native-ui/toast";
import { useAction, useQuery } from "convex/react";
import { useState } from "react";
import { SwitchRow } from "@/ui/SwitchRow";

export function AveRepoSwitchRow({ repoId }: { repoId: Id<"githubRepos"> }) {
  const aveRepoId = useQuery(api.aveSettings.getAveRepo, {});
  const setAveRepo = useAction(api.aveSettingsNode.setAveRepo);
  const [saving, setSaving] = useState(false);
  const toggle = (on: boolean) => {
    setSaving(true);
    setAveRepo({ repoId: on ? repoId : null })
      .catch((error: Error) => toast.error(readableServerError(error, "Couldn't change the Manager Ave repo"), { id: "ave-repo" }))
      .finally(() => setSaving(false));
  };
  return (
    <SwitchRow
      title="Use for Manager Ave"
      checked={aveRepoId === repoId}
      disabled={aveRepoId === undefined || saving}
      onCheckedChange={toggle}
    />
  );
}
