import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import { patchLoadedQuery } from "@vvedantb/server";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import type { OptimisticLocalStore } from "convex/browser";
import type { FunctionReturnType } from "convex/server";
import { usePerAppLists } from "@eva/shared/appFilter";
import { mergeSystemAutomations } from "@eva/shared/automations";
import {
  Button,
  CenteredSpinner,
  tokenTransition,
  staggerDelay,
  CountPop,
} from "@vvedantb/ui";
import { IconPlus } from "@tabler/icons-react";
import { m } from "motion/react";
import { AppFilter } from "@/lib/components/AppFilter";
import { NewAutomationPopover } from "@/lib/components/automations/NewAutomationPopover";
import { PageWrapper } from "@/lib/components/PageWrapper";
import { useAppFilter } from "@/lib/hooks/useAppFilter";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { SystemAutomationCard } from "./_components/SystemAutomationCard";

type SystemEntry = FunctionReturnType<
  typeof api.automations.listSystemAutomations
>[number];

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

/** The built-in automations of the app filter's apps. */
export function AutomationsHubClient() {
  const repos = useQuery(api.githubRepos.list, {});
  const appFilter = useAppFilter(repos);
  const apps = appFilter.apps;
  const lists = usePerAppLists<SystemEntry>(
    api.automations.listSystemAutomations,
    "systemAutomations",
    apps?.map((app) => app._id),
  );
  const automations =
    apps === undefined || lists === undefined
      ? undefined
      : mergeSystemAutomations(
          apps.map((app) => ({ app, entries: lists.get(app._id) ?? [] })),
        );

  const install = useMutation(
    api.automations.installSystemAutomation,
  ).withOptimisticUpdate(patchInstalled(true));
  const uninstall = useMutation(
    api.automations.uninstallSystemAutomation,
  ).withOptimisticUpdate(patchInstalled(false));

  const installedCount =
    automations?.filter(({ installs }) => installs.length > 0).length ?? 0;

  return (
    <PageWrapper
      title="Automations Hub"
      headerRight={
        <>
          {repos !== undefined && repos.length > 1 && (
            <AppFilter
              value={appFilter.value}
              repos={repos}
              onChange={appFilter.setValue}
            />
          )}
          <NewAutomationPopover defaultAppId={appFilter.selected?._id}>
            <Button size="sm">
              <IconPlus size={16} />
              New
            </Button>
          </NewAutomationPopover>
        </>
      }
      stableScrollbarGutter
    >
      <div className="flex flex-col gap-5">
        {automations !== undefined && (
          <div className="flex justify-end px-4">
            <CountPop
              label={`${installedCount}/${automations.length}`}
              className="shrink-0 text-2xs tabular-nums text-muted-foreground"
            >
              {installedCount} of {automations.length} installed
            </CountPop>
          </div>
        )}

        {automations === undefined ? (
          <CenteredSpinner label="Loading automations" />
        ) : (
          <div className="grid auto-rows-fr gap-3 sm:grid-cols-2">
            {automations.map((automation, index) => (
              <m.div
                key={automation.entry.key}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  ...tokenTransition.base,
                  delay: staggerDelay(index),
                }}
              >
                <SystemAutomationCard
                  automation={automation}
                  oneApp={apps?.length === 1}
                  onInstall={(app) => {
                    void catchMutationError(
                      install({ repoId: app._id, key: automation.entry.key }),
                      "Couldn't install automation",
                      "system-automation-install",
                    );
                  }}
                  onUninstall={(app) => {
                    void catchMutationError(
                      uninstall({ repoId: app._id, key: automation.entry.key }),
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
