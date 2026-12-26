import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import { patchLoadedQuery } from "@vvedantb/server";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import type { OptimisticLocalStore } from "convex/browser";
import {
  CenteredSpinner,
  tokenTransition,
  staggerDelay,
  CountPop,
} from "@vvedantb/ui";
import { m } from "motion/react";
import { AppFilter } from "@/lib/components/AppFilter";
import { PageWrapper } from "@/lib/components/PageWrapper";
import { automationsHubHref } from "@/lib/components/sidebar/_utils/repoAutomationPaths";
import { useRepo } from "@/lib/contexts/RepoContext";
import { useLastPickedApp } from "@/lib/hooks/useLastPickedApp";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import { SystemAutomationCard } from "./_components/SystemAutomationCard";
import { NewAutomationButton } from "./_components/NewAutomationButton";
import { catchMutationError } from "@/lib/utils/mutationToast";

function patchInstalled(installed: boolean) {
  return (
    localStore: OptimisticLocalStore,
    args: { repoId: Id<"githubRepos">; key: string },
  ) => {
    patchLoadedQuery(
      localStore,
      api.automations.listSystemAutomations,
      { repoId: args.repoId },
      (current) =>
        current.map((entry) =>
          entry.key === args.key
            ? {
                ...entry,
                installed,
                enabled: installed,
                numId: installed ? entry.numId : null,
              }
            : entry,
        ),
    );
  };
}

export const Route = createFileRoute("/_repo/$owner/$repo/automations/")({
  staticData: { title: "Automations Hub" },
  component: AutomationsHubPage,
});

function HubAppPicker() {
  const { repoId } = useRepo();
  const navigate = useNavigate();
  const lastPicked = useLastPickedApp();
  const repos = useQuery(api.githubRepos.list, {});
  if (repos === undefined || repos.length < 2) return null;
  return (
    <AppFilter
      allowAll={false}
      value={repoId}
      repos={repos}
      onChange={(picked) => {
        const app = repos.find((repo) => repo._id === picked);
        if (app === undefined) return;
        lastPicked.remember(app._id);
        void navigate({ to: toInternalRepoHref(automationsHubHref(app)) });
      }}
    />
  );
}

function AutomationsHubPage() {
  const { repoId, basePath } = useRepo();
  const systemAutomations = useQuery(api.automations.listSystemAutomations, {
    repoId,
  });

  const install = useMutation(
    api.automations.installSystemAutomation,
  ).withOptimisticUpdate(patchInstalled(true));
  const uninstall = useMutation(
    api.automations.uninstallSystemAutomation,
  ).withOptimisticUpdate(patchInstalled(false));

  const installedCount =
    systemAutomations?.filter((entry) => entry.installed).length ?? 0;

  return (
    <PageWrapper
      title="Automations Hub"
      headerRight={
        <>
          <HubAppPicker />
          <NewAutomationButton />
        </>
      }
      stableScrollbarGutter
    >
      <div className="flex flex-col gap-5">
        {systemAutomations !== undefined && (
          <div className="flex justify-end px-4">
            <CountPop
              label={`${installedCount}/${systemAutomations.length}`}
              className="shrink-0 text-2xs tabular-nums text-muted-foreground"
            >
              {installedCount} of {systemAutomations.length} installed
            </CountPop>
          </div>
        )}

        {systemAutomations === undefined ? (
          <CenteredSpinner label="Loading automations" />
        ) : (
          <div className="grid auto-rows-fr gap-3 sm:grid-cols-2">
            {systemAutomations.map((entry, index) => (
              <m.div
                key={entry.key}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  ...tokenTransition.base,
                  delay: staggerDelay(index),
                }}
              >
                <SystemAutomationCard
                  entryKey={entry.key}
                  readOnly={entry.readOnly}
                  title={entry.title}
                  blurb={entry.blurb}
                  cronSchedule={entry.cronSchedule}
                  trigger={entry.trigger}
                  installed={entry.installed}
                  numId={entry.numId}
                  basePath={basePath}
                  onInstall={() => {
                    void catchMutationError(
                      install({ repoId, key: entry.key }),
                      "Couldn't install automation",
                      "system-automation-install",
                    );
                  }}
                  onUninstall={() => {
                    void catchMutationError(
                      uninstall({ repoId, key: entry.key }),
                      "Couldn't uninstall automation",
                      "system-automation-uninstall",
                    );
                  }}
                />
              </m.div>
            ))}
          </div>
        )}
      </div>
    </PageWrapper>
  );
}
