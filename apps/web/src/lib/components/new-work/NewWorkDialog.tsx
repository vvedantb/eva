import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { AppRepoScope } from "@/lib/contexts/RepoContext";
import { useAppFilter } from "@/lib/hooks/useAppFilter";
import { useLastPickedApp } from "@/lib/hooks/useLastPickedApp";
import { useShortcut } from "@/lib/hotkeys/useShortcut";
import { NewWorkForm } from "./NewWorkForm";
import { useNewWork } from "./useNewWork";

/**
 * The one New dialog, mounted once in the app shell and opened from any page
 * through the URL (`useNewWork`). The app is the link's (`newRepo`), else the
 * last picked one, else the saved app filter's, else the first app. Its shortcut works on every page.
 */
export function NewWorkDialog() {
  const newWork = useNewWork();
  const { params } = newWork;
  useShortcut("newQuickTask", (e) => {
    e.preventDefault();
    newWork.open();
  });
  const repos = useQuery(api.githubRepos.list, {});
  const appFilter = useAppFilter(repos);
  const lastPicked = useLastPickedApp();
  const repo =
    repos?.find((row) => row._id === params.newRepo) ??
    repos?.find((row) => row._id === lastPicked.appId) ??
    appFilter.selected ??
    repos?.[0];
  const draftId = params.new === "1" ? null : params.new;
  const drafts = useQuery(
    api.agentTasks.listDrafts,
    params.new !== null && draftId !== null && repo ? { repoId: repo._id } : "skip",
  );

  if (params.new === null || repo === undefined) return null;
  if (draftId !== null && drafts === undefined) return null;
  const initialDraft = drafts?.find((draft) => draft._id === draftId);
  const stack =
    params.stackOn !== null && params.stackBase !== null
      ? { prNumber: params.stackOn, headRef: params.stackBase }
      : null;

  return (
    <AppRepoScope app={repo}>
      <NewWorkForm
        key={initialDraft?._id ?? "new"}
        initialDraft={initialDraft}
        stack={stack}
        onClose={newWork.close}
        onSwitchRepo={(repoId) => {
          lastPicked.remember(repoId);
          newWork.switchRepo(repoId);
        }}
      />
    </AppRepoScope>
  );
}
