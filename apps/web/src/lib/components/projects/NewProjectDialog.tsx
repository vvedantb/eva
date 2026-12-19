import { useState } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { AppFilter } from "@/lib/components/AppFilter";
import { NewProjectModal } from "@/lib/components/projects/NewProjectModal";
import { AppRepoScope } from "@/lib/contexts/RepoContext";
import { useAppFilter } from "@/lib/hooks/useAppFilter";

/**
 * New project modal with an app picker. Starts on the app filter's app (else
 * the first app) and keeps the draft when the person switches app.
 */
export function NewProjectDialog({ onClose }: { onClose: () => void }) {
  const repos = useQuery(api.githubRepos.list, {});
  const appFilter = useAppFilter(repos);
  const [appId, setAppId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const app =
    repos?.find((repo) => repo._id === appId) ??
    appFilter.selected ??
    repos?.[0];
  if (app === undefined) return null;
  return (
    <AppRepoScope key={app._id} app={app}>
      <NewProjectModal
        isOpen
        onClose={onClose}
        initialPrompt={draft}
        onPromptChange={setDraft}
        appPicker={
          (repos?.length ?? 0) > 1 ? (
            <AppFilter
              allowAll={false}
              value={app._id}
              onChange={setAppId}
              repos={repos ?? []}
              className="h-7"
            />
          ) : undefined
        }
      />
    </AppRepoScope>
  );
}
