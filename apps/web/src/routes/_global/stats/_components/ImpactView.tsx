import type { Id } from "@eva/backend";
import { useImpactOverview } from "@eva/shared/impactOverview";
import { cn, CenteredSpinner, tokenTransition } from "@vvedantb/ui";
import { m } from "motion/react";
import { Kpi, KpiGroup } from "@/lib/components/analytics/Kpi";
import { PRsOverTimeChart } from "@/lib/components/analytics/PRsOverTimeChart";
import { EvaMergeShareChart } from "@/lib/components/analytics/EvaMergeShareChart";
import { SessionFunnel } from "@/lib/components/analytics/SessionFunnel";
import { RunsOverTimeChart } from "@/lib/components/analytics/RunsOverTimeChart";
import { Leaderboard } from "@/lib/components/analytics/Leaderboard";
import { ActivityHeatmap } from "@/lib/components/analytics/ActivityHeatmap";
import {
  HOURS_SAVED_PER_TASK,
  type TimeRange,
} from "@/lib/components/analytics/timeRange";
import { formatDurationCompactMs } from "@eva/shared/duration";
import {
  IconGitPullRequest,
  IconPercentage,
  IconChecklist,
  IconGitMerge,
  IconClockBolt,
  IconTargetArrow,
  IconClock,
} from "@vvedantb/ui/icons";
import { useLoadedFade } from "@/lib/hooks/useLoadedFade";

interface ImpactViewProps {
  repoIds: Id<"githubRepos">[];
  range: TimeRange;
  now: number;
}

/** The Impact tab: what Eva delivered (PRs, tasks, time saved) for the picked apps. */
export function ImpactView({ repoIds, range, now }: ImpactViewProps) {
  const overview = useImpactOverview(repoIds, range, now);
  const loadedFade = useLoadedFade(overview === undefined);
  if (!overview) {
    return <CenteredSpinner label="Loading stats" className="min-h-144" />;
  }
  const { stats: impactStats, timeline, leaderboard, heatmap, timelineStart, bucketSizeMs } = overview;

  return (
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
            "prevShipRate" in impactStats ? impactStats.prevShipRate : undefined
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
          icon={IconClock}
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
        endTime={now}
        bucketSizeMs={bucketSizeMs}
      />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <RunsOverTimeChart timeline={timeline} />
        </div>
        <Leaderboard entries={leaderboard} />
      </div>
    </div>
  );
}
