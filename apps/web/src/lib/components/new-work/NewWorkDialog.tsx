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
 * last picked one, else the saved app filter's, else the first app. A computer opens only
 * when the person picks it, because its agent has all their rights. Its shortcut works on every page.
 */
export function NewWorkDialog() {
  const newWork = useNewWork();
  const { params } = newWork;
  useShortcut("newQuickTask", (e) => {
    e.preventDefault();
    newWork.open();
  });
  const repos = useQuery(api.githubRepos.listWithComputers, {});
  const apps = repos?.filter(({ computerId }) => computerId === undefined);
  const appFilter = useAppFilter(apps);
  const lastPicked = useLastPickedApp();
  const repo =
    repos?.find((row) => row._id === params.newRepo) ??
    apps?.find((row) => row._id === lastPicked.appId) ??
    appFilter.selected ??
    apps?.[0] ??
    repos?.[0];
  const draftId = params.new === "1" ? null : params.new;
  const drafts = useQuery(
    api.sessions.listDrafts,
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
          if (apps?.some((app) => app._id === repoId)) lastPicked.remember(repoId);
          newWork.switchRepo(repoId);
        }}
      />
    </AppRepoScope>
  );
}
