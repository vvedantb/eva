import { getRouteApi } from "@tanstack/react-router";
import { useQueryState } from "nuqs";
import {
  searchParser,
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
import { RunsView } from "./_components/RunsView";
import {
  STATS_VIEW_ORDER,
  StatsViewTabs,
  statsViewFromPath,
  type StatsView,
} from "./_components/StatsViewTabs";

const route = getRouteApi("/_global/stats/{-$view}");

/**
 * Stats for one app or every app, opened from the rail: Impact (what Eva
 * delivered), Usage (what it cost) and Runs (every completion, by project and
 * by type). The queries take a list of app ids, so "All apps" and a single app
 * share one code path.
 */
export function StatsClient() {
  const repos = useQuery(api.githubRepos.list, {});
  const appFilter = useAppFilter(repos);
  const [timeRange, setTimeRange] = useQueryState("range", timeRangeParser);
  const view = statsViewFromPath(route.useParams().view);
  const navigate = route.useNavigate();
  const setView = (next: StatsView) =>
    void navigate({
      to: "/stats/{-$view}",
      params: { view: next === "impact" ? undefined : next },
      search: true,
      replace: true,
    });
  const [searchQuery, setSearchQuery] = useQueryState("q", searchParser);
  const repoIds = appFilter.apps?.map((repo) => repo._id);

  const now = useQuantizedNow(timeRange === "24h" ? HOUR_MS : DAY_MS);
  const title = TIME_RANGE_LABELS[timeRange];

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
          {view === "runs" ? (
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
              ) : (
                <RunsView
                  repoIds={repoIds}
                  startTime={getStartTime(timeRange, now)}
                  title={title}
                  query={(searchQuery ?? "").toLowerCase().trim()}
                />
              )}
            </SettingsStack>
          )}
        </TabsTransition>
      )}
    </PageWrapper>
  );
}
