import { useEffect } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import { usePaginatedQuery } from "convex-helpers/react";
import { api, DAILY_STANDUP_KEY } from "@eva/backend";
import { standupEntryHeading, standupEntryTime } from "@eva/shared";
import {
  cn,
  CenteredSpinner,
  tokenTransition,
  staggerDelay,
  Markdown,
  EmptyState,
  Button,
  Spinner,
} from "@vvedantb/ui";
import { m } from "motion/react";
import { IconSunrise, IconPlus } from "@tabler/icons-react";
import dayjs from "dayjs";
import { PageWrapper } from "@/lib/components/PageWrapper";
import { AppFilter } from "@/lib/components/AppFilter";
import { AppLogo } from "@/lib/components/AppLogo";
import { useStandupStatuses } from "@/lib/components/today/useAppStandups";
import { useAppFilter } from "@/lib/hooks/useAppFilter";
import { repoDisplayLabel } from "@/lib/utils/repoGrouping";
import { withMutationToast } from "@/lib/utils/mutationToast";

/** Standups the page shows at first and adds on each "Load older". */
const STANDUP_PAGE_SIZE = 10;

const standupProseClass =
  "text-sm " +
  "[&_h1]:text-xs [&_h2]:text-xs [&_h3]:text-xs [&_h4]:text-xs " +
  "[&_h1]:font-medium [&_h2]:font-medium [&_h3]:font-medium [&_h4]:font-medium " +
  "[&_h1]:uppercase [&_h2]:uppercase [&_h3]:uppercase [&_h4]:uppercase " +
  "[&_h1]:tracking-wide [&_h2]:tracking-wide [&_h3]:tracking-wide [&_h4]:tracking-wide " +
  "[&_h1]:text-muted-foreground [&_h2]:text-muted-foreground [&_h3]:text-muted-foreground [&_h4]:text-muted-foreground " +
  "[&_h1]:mt-4 [&_h2]:mt-4 [&_h3]:mt-4 [&_h4]:mt-4 " +
  "[&_h1]:mb-1.5 [&_h2]:mb-1.5 [&_h3]:mb-1.5 [&_h4]:mb-1.5 " +
  "[&_ul]:my-0 [&_li]:my-0.5 [&_p]:my-1.5";

/**
 * Every published "Daily standup" run as a changelog-style timeline, for one
 * app or all of them (newest first, each post tagged with its app), paged on
 * the server (`today.listStandupPage`) with "Load older". Opening
 * the page marks the shown apps' standups read.
 */
export function TodayClient() {
  const repos = useQuery(api.githubRepos.list, {});
  const appFilter = useAppFilter(repos);
  const selectedRepo = appFilter.selected;
  const shownRepos = appFilter.apps ?? [];
  const shownIds = shownRepos.map((repo) => repo._id);
  const statusOf = useStandupStatuses(shownIds);
  const standups = usePaginatedQuery(
    api.today.listStandupPage,
    repos === undefined ? "skip" : { repoIds: shownIds },
    { initialNumItems: STANDUP_PAGE_SIZE },
  );
  const install = useMutation(api.automations.installSystemAutomation);
  const markRead = useMutation(api.today.markStandupsRead);

  const unreadIds = shownIds.filter(
    (repoId) => (statusOf(repoId)?.unreadAt ?? null) !== null,
  );
  const unreadKey = unreadIds.join(",");
  useEffect(() => {
    if (unreadKey === "") return;
    for (const repoId of unreadKey.split(",")) {
      const repo = repos?.find((row) => row._id === repoId);
      if (repo) void markRead({ repoId: repo._id });
    }
  }, [unreadKey, repos, markRead]);

  const timeline =
    repos === undefined || standups.status === "LoadingFirstPage"
      ? undefined
      : standups.results;
  const anyEnabled = shownIds.some(
    (repoId) => statusOf(repoId)?.enabled === true,
  );
  const repoById = new Map((repos ?? []).map((repo) => [repo._id, repo]));
  const showAppOnEntries = selectedRepo === undefined && shownRepos.length > 1;

  return (
    <PageWrapper
      title="Today"
      comfortable
      headerRight={
        <AppFilter
          value={appFilter.value}
          onChange={appFilter.setValue}
          repos={repos ?? []}
        />
      }
    >
      {timeline === undefined ? (
        <CenteredSpinner label="Loading standups" />
      ) : timeline.length === 0 ? (
        anyEnabled ? (
          <EmptyState.Root>
            <EmptyState.Icon icon={IconSunrise} size={24} />
            <EmptyState.Title>No standups yet</EmptyState.Title>
            <EmptyState.Description>
              The Daily standup automation is on — its first summary will show
              up here after the next scheduled run.
            </EmptyState.Description>
          </EmptyState.Root>
        ) : (
          <EmptyState.Root>
            <EmptyState.Icon icon={IconSunrise} size={24} />
            <EmptyState.Title>Daily standup is off</EmptyState.Title>
            <EmptyState.Description>
              {selectedRepo
                ? "Turn on the Daily standup automation and eva will post a short summary of what shipped here every morning."
                : "Pick an app above to turn on its Daily standup."}
            </EmptyState.Description>
            {selectedRepo ? (
              <EmptyState.Actions>
                <Button
                  size="sm"
                  onClick={() => {
                    void withMutationToast(
                      install({
                        repoId: selectedRepo._id,
                        key: DAILY_STANDUP_KEY,
                      }),
                      "Daily standup switched on",
                      "Couldn't switch on Daily standup",
                      "daily-standup-install",
                    );
                  }}
                  className="mt-6"
                >
                  <IconPlus size={16} />
                  Turn on Daily standup
                </Button>
              </EmptyState.Actions>
            ) : null}
          </EmptyState.Root>
        )
      ) : (
        <ol className="relative space-y-4 border-l border-border pl-6 sm:pl-8">
          {timeline.map((entry, index) => {
            const entryRepo = repoById.get(entry.repoId);
            return (
              <m.li
                key={entry.id}
                className="relative"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  ...tokenTransition.base,
                  delay: staggerDelay(index),
                }}
              >
                <span
                  className={cn(
                    "absolute -left-6 top-4 size-2 rounded-full ring-4 ring-background sm:-left-8",
                    index === 0 ? "bg-primary" : "bg-border",
                  )}
                  aria-hidden
                />
                <article className="rounded-surface bg-card">
                  <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                    <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                      {showAppOnEntries && entryRepo ? (
                        <>
                          <AppLogo repo={entryRepo} size={16} />
                          <span className="truncate">
                            {repoDisplayLabel(entryRepo)}
                          </span>
                          <span className="text-muted-foreground">·</span>
                        </>
                      ) : null}
                      <span className="shrink-0">
                        {standupEntryHeading(entry.publishedAt)}
                      </span>
                    </h2>
                    <time
                      dateTime={dayjs(entry.publishedAt).toISOString()}
                      className="shrink-0 text-2xs tabular-nums text-muted-foreground"
                    >
                      {standupEntryTime(entry.publishedAt)}
                    </time>
                  </header>
                  <div className="px-4 py-3">
                    <Markdown className={standupProseClass}>
                      {entry.content}
                    </Markdown>
                  </div>
                </article>
              </m.li>
            );
          })}
          {standups.status === "CanLoadMore" ||
          standups.status === "LoadingMore" ? (
            <li>
              <Button
                size="xs"
                variant="secondary"
                onClick={() => standups.loadMore(STANDUP_PAGE_SIZE)}
                disabled={standups.status === "LoadingMore"}
              >
                {standups.status === "LoadingMore" ? (
                  <Spinner size="sm" />
                ) : null}
                Load older
              </Button>
            </li>
          ) : null}
        </ol>
      )}
    </PageWrapper>
  );
}
