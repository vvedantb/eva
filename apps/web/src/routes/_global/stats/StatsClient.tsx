import { useQueryState } from "nuqs";
import {
  searchParser,
  statsViewParser,
  timeRangeParser,
} from "@/lib/search-params";
import { useAppFilter } from "@/lib/hooks/useAppFilter";
import { api } from "@eva/backend";
import { useQuery } from "convex-helpers/react/cache/hooks";
import {
  CenteredSpinner,
  SettingsStack,
  TabsTransition,
  ToggleSearch,
} from "@vvedantb/ui";
import { AppFilter } from "@/lib/components/AppFilter";
import { PageWrapper } from "@/lib/components/PageWrapper";
import { TimeRangeFilter } from "@/lib/components/analytics/TimeRangeFilter";
import {
  DAY_MS,
  HOUR_MS,
  TIME_RANGE_LABELS,
  getStartTime,
} from "@/lib/components/analytics/timeRange";
import { useQuantizedNow } from "@/lib/hooks/useQuantizedNow";
import { ImpactView } from "./_components/ImpactView";
import { UsageOverviewView } from "./_components/UsageOverviewView";
import {
  ProjectLedgerView,
  TypeLedgerView,
} from "./_components/LedgerView";
import {
  STATS_VIEW_ORDER,
  StatsViewTabs,
} from "./_components/StatsViewTabs";

/**
 * Stats for one app or every app, opened from the rail: Impact (what Eva
 * delivered), Usage (what it cost) and the completion ledger By type and By
 * project. The queries take a list of app ids, so "All apps" and a single app
 * share one code path.
 */
export function StatsClient() {
  const repos = useQuery(api.githubRepos.list, {});
  const appFilter = useAppFilter(repos);
  const [timeRange, setTimeRange] = useQueryState("range", timeRangeParser);
  const [view, setView] = useQueryState("view", statsViewParser);
  const [searchQuery, setSearchQuery] = useQueryState("q", searchParser);
  const repoIds = appFilter.apps?.map((repo) => repo._id);

  const now = useQuantizedNow(timeRange === "24h" ? HOUR_MS : DAY_MS);
  const title = TIME_RANGE_LABELS[timeRange];
  const isLedger = view === "type" || view === "project";
  const ledgerProps = {
    startTime: getStartTime(timeRange, now),
    title,
    query: (searchQuery ?? "").toLowerCase().trim(),
  };

  return (
    <PageWrapper
      title="Stats"
      layout="wide"
      headerRight={
        <div className="flex items-center gap-2">
          <AppFilter
            value={appFilter.value}
            onChange={appFilter.setValue}
            repos={repos ?? []}
          />
          <TimeRangeFilter value={timeRange} onChange={setTimeRange} />
        </div>
      }
      toolbar={
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2">
          <StatsViewTabs value={view} onChange={setView} />
          {isLedger ? (
            <div className="ml-auto">
              <ToggleSearch
                value={searchQuery ?? ""}
                onChange={setSearchQuery}
                placeholder="Search"
              />
            </div>
          ) : null}
        </div>
      }
    >
      {repoIds === undefined ? (
        <CenteredSpinner label="Loading stats" className="min-h-144" />
      ) : (
        <TabsTransition value={view} order={STATS_VIEW_ORDER}>
          {view === "impact" ? (
            <ImpactView repoIds={repoIds} range={timeRange} now={now} />
          ) : (
            <SettingsStack>
              {view === "usage" ? (
                <UsageOverviewView
                  repoIds={repoIds}
                  range={timeRange}
                  now={now}
                  title={title}
                />
              ) : view === "type" ? (
                <TypeLedgerView repoIds={repoIds} {...ledgerProps} />
              ) : (
                <ProjectLedgerView repoIds={repoIds} {...ledgerProps} />
              )}
            </SettingsStack>
          )}
        </TabsTransition>
      )}
    </PageWrapper>
  );
}
