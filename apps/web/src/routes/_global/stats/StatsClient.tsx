import { useQueryState } from "nuqs";
import {
  STATS_ALL_APPS,
  statsAppParser,
  timeRangeParser,
} from "@/lib/search-params";
import { api } from "@eva/backend";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { cn, CenteredSpinner, tokenTransition } from "@vvedantb/ui";
import { m } from "motion/react";
import { AppFilter } from "@/lib/components/analytics/AppFilter";
import { PageWrapper } from "@/lib/components/PageWrapper";
import { Kpi, KpiGroup } from "@/lib/components/analytics/Kpi";
import { PRsOverTimeChart } from "@/lib/components/analytics/PRsOverTimeChart";
import { EvaMergeShareChart } from "@/lib/components/analytics/EvaMergeShareChart";
import { SessionFunnel } from "@/lib/components/analytics/SessionFunnel";
import { ActivityTimelineChart } from "@/lib/components/analytics/ActivityTimelineChart";
import { Leaderboard } from "@/lib/components/analytics/Leaderboard";
import { ActivityHeatmap } from "@/lib/components/analytics/ActivityHeatmap";
import { TimeRangeFilter } from "@/lib/components/analytics/TimeRangeFilter";
import {
  getStartTime,
  getPreviousStartTime,
  getBucketSize,
  DAY_MS,
} from "@/lib/components/analytics/timeRange";
import { useQuantizedNow } from "@/lib/hooks/useQuantizedNow";
import { formatDurationCompactMs } from "@eva/shared/duration";
import {
  IconGitPullRequest,
  IconPercentage,
  IconChecklist,
  IconGitMerge,
  IconClockBolt,
  IconTargetArrow,
  IconClockHour4,
} from "@tabler/icons-react";
import { useLoadedFade } from "@/lib/hooks/useLoadedFade";

const STATS_RANGES = ["7d", "30d", "90d", "all"] as const;

const HOURS_SAVED_PER_TASK = 2;

/**
 * Stats for one app or every app, opened from the rail. The queries take a
 * list of app ids, so "All apps" and a single app share one code path.
 */
export function StatsClient() {
  const repos = useQuery(api.githubRepos.list, {});
  const [app, setApp] = useQueryState("app", statsAppParser);
  const [timeRange, setTimeRange] = useQueryState("range", timeRangeParser);
  const selectedRepo = repos?.find((repo) => repo._id === app);
  const repoIds =
    repos === undefined
      ? undefined
      : selectedRepo
        ? [selectedRepo._id]
        : repos.map((repo) => repo._id);

  const today = useQuantizedNow(DAY_MS);

  const startTime = getStartTime(timeRange, today);
  const bucketSize = getBucketSize(timeRange);
  const timelineStart = startTime ?? today - 90 * DAY_MS;

  const impactStats = useQuery(
    api.analytics.getImpactStats,
    repoIds
      ? {
          repoIds,
          startTime,
          previousStartTime: getPreviousStartTime(timeRange, today),
        }
      : "skip",
  );
  const timeline = useQuery(
    api.analytics.getActivityTimeline,
    repoIds
      ? {
          repoIds,
          startTime: timelineStart,
          endTime: today,
          bucketSizeMs: bucketSize,
        }
      : "skip",
  );
  const leaderboard = useQuery(
    api.analytics.getLeaderboard,
    repoIds ? { repoIds, startTime } : "skip",
  );
  const heatmap = useQuery(
    api.analytics.getActivityHeatmap,
    repoIds ? { repoIds, startTime: today - 365 * DAY_MS } : "skip",
  );

  const isLoading =
    repoIds === undefined ||
    impactStats === undefined ||
    timeline === undefined ||
    leaderboard === undefined ||
    heatmap === undefined;
  const loadedFade = useLoadedFade(isLoading);

  return (
    <PageWrapper
      title="Stats"
      comfortable
      insetHeader
      headerRight={
        <div className="flex items-center gap-2">
          <AppFilter
            value={selectedRepo ? selectedRepo._id : STATS_ALL_APPS}
            onChange={(next) => {
              void setApp(next);
            }}
            repos={repos ?? []}
          />
          <TimeRangeFilter
            value={timeRange}
            onChange={setTimeRange}
            ranges={STATS_RANGES}
          />
        </div>
      }
    >
      {isLoading ? (
        <CenteredSpinner label="Loading stats" className="min-h-144" />
      ) : (
        <div className={cn("space-y-8", loadedFade)}>
          <ActivityHeatmap data={heatmap} />

          <KpiGroup className="lg:grid-cols-3">
            <Kpi
              icon={IconGitPullRequest}
              label="PRs Shipped"
              value={impactStats.prsShipped}
              currentValue={impactStats.prsShipped}
              previousValue={
                "prevPrsShipped" in impactStats
                  ? impactStats.prevPrsShipped
                  : undefined
              }
            />
            <Kpi
              icon={IconPercentage}
              label="Cook Rate"
              value={`${impactStats.shipRate}%`}
              subtitle={`${impactStats.tasksCompleted} of ${impactStats.tasksRan} settled tasks`}
              currentValue={impactStats.shipRate}
              previousValue={
                "prevShipRate" in impactStats
                  ? impactStats.prevShipRate
                  : undefined
              }
            />
            <Kpi
              icon={IconChecklist}
              label="Tasks Completed"
              value={impactStats.tasksCompleted}
              currentValue={impactStats.tasksCompleted}
              previousValue={
                "prevTasksCompleted" in impactStats
                  ? impactStats.prevTasksCompleted
                  : undefined
              }
            />
          </KpiGroup>

          <KpiGroup className="lg:grid-cols-3">
            <Kpi
              icon={IconGitMerge}
              label="PRs Merged"
              value={impactStats.prsMerged}
              subtitle={`${impactStats.mergeRate}% of session PRs merged`}
              currentValue={impactStats.prsMerged}
              previousValue={
                "prevPrsMerged" in impactStats
                  ? impactStats.prevPrsMerged
                  : undefined
              }
            />
            <Kpi
              icon={IconClockBolt}
              label="Median Time to PR"
              value={
                impactStats.medianTimeToPrMs === undefined
                  ? "—"
                  : formatDurationCompactMs(impactStats.medianTimeToPrMs)
              }
              subtitle="task created to PR opened"
            />
            <Kpi
              icon={IconTargetArrow}
              label="First-Try Rate"
              value={`${impactStats.firstTryRate}%`}
              subtitle="tasks done in one run"
              currentValue={impactStats.firstTryRate}
              previousValue={
                "prevFirstTryRate" in impactStats
                  ? impactStats.prevFirstTryRate
                  : undefined
              }
            />
          </KpiGroup>

          <m.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={tokenTransition.base}
          >
            <Kpi
              icon={IconClockHour4}
              label="Estimated Hours Saved"
              value={`${impactStats.tasksCompleted * HOURS_SAVED_PER_TASK}h`}
              subtitle={`est. ${HOURS_SAVED_PER_TASK}h saved per completed task · agent worked ${formatDurationCompactMs(impactStats.agentWorkMs)}`}
              size="lg"
            />
          </m.div>

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <PRsOverTimeChart timeline={timeline} />
            </div>
            <SessionFunnel
              totalSessions={impactStats.totalSessions}
              sessionsWithPr={impactStats.sessionsWithPr}
            />
          </div>

          <EvaMergeShareChart
            repoIds={repoIds}
            startTime={timelineStart}
            endTime={today}
            bucketSizeMs={bucketSize}
          />

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <ActivityTimelineChart timeline={timeline} />
            </div>
            <Leaderboard entries={leaderboard} />
          </div>
        </div>
      )}
    </PageWrapper>
  );
}
