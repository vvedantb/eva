import { api } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconRefresh } from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/button";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsSection } from "@vvedantb/native-ui/layout";
import { CenteredSpinner, ConfirmDialog } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useAction, useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { View } from "react-native";
import { CodebaseCheckList } from "@/settings/CodebaseCheckList";
import { NewAppsSheet, type NewApp } from "@/settings/NewAppsSheet";
import { useScheme } from "@/ui/theme";

const ALL_REPOS = { includeHidden: true };

/**
 * Settings → Codebases, the web Codebases page's ⋯ menu: Sync Repos (after
 * the web's confirm; new monorepo apps open "New apps found") and Visible
 * Codebases, every codebase and app with a checkbox, ticked shown and
 * unticked hidden (`githubRepos.toggleHidden`). Hidden apps leave every app
 * list, as on the web: `githubRepos.list` drops them.
 */
export default function CodebasesSettingsScreen() {
  const theme = EVA_THEME[useScheme()];
  const repos = useQuery(api.githubRepos.list, ALL_REPOS);
  const syncRepos = useAction(api.github.syncRepos);
  const toggleHidden = useMutation(api.githubRepos.toggleHidden).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.githubRepos.list, ALL_REPOS);
    if (current) store.setQuery(api.githubRepos.list, ALL_REPOS, current.map((repo) => (repo._id === args.repoId ? { ...repo, hidden: args.hidden } : repo)));
  });
  const [confirming, setConfirming] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [newApps, setNewApps] = useState<ReadonlyArray<NewApp>>([]);

  const sync = () => {
    setSyncing(true);
    syncRepos({})
      .then(
        ({ newApps: found }) => {
          if (found.length > 0) setNewApps(found);
          else toast.success("Repos synced. No new apps found.", { id: "repo-sync" });
        },
        () => toast.error("Could not sync your repositories.", { id: "repo-sync" }),
      )
      .then(() => setSyncing(false));
  };

  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Codebases" fallbackHref="/settings" />
      {repos === undefined ? (
        <CenteredSpinner label="Loading codebases" />
      ) : (
        <ScreenContainer>
          <View className="gap-6">
            <Button
              variant="secondary"
              loading={syncing}
              disabled={syncing}
              leftIcon={<IconRefresh size={16} color={theme.foreground} />}
              onPress={() => setConfirming(true)}
            >
              {syncing ? "Syncing..." : "Sync Repos"}
            </Button>
            <SettingsSection title="Visible Codebases">
              <CodebaseCheckList
                items={repos.map((repo) => ({
                  key: repo._id,
                  codebase: `${repo.owner}/${repo.name}`,
                  label: repo.rootDirectory?.split("/").pop() ?? repo.name,
                  checked: repo.hidden !== true,
                }))}
                onCheckedChange={(item, checked) => {
                  const repo = repos.find((candidate) => candidate._id === item.key);
                  if (!repo) return;
                  toggleHidden({ repoId: repo._id, hidden: !checked }).catch(() =>
                    toast.error("Couldn't update codebase visibility", { id: "repo-visibility" }),
                  );
                }}
              />
            </SettingsSection>
          </View>
        </ScreenContainer>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Sync Repos"
        description="This will re-sync all repositories from GitHub. Continue?"
        confirmLabel="Sync"
        onConfirm={sync}
      />
      {newApps.length > 0 ? <NewAppsSheet apps={newApps} onClose={() => setNewApps([])} /> : null}
    </View>
  );
}
