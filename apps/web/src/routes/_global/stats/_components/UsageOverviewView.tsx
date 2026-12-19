import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import {
  CenteredSpinner,
  SettingsSection,
  SettingsEmptyState,
} from "@vvedantb/ui";
import { IconChartBarOff } from "@tabler/icons-react";
import {
  DAY_MS,
  HOUR_MS,
  getStartTime,
  getPreviousStartTime,
  type TimeRange,
} from "@/lib/components/analytics/timeRange";
import { bucketStartsBetween } from "../_utils";
import { UsageOverview } from "./UsageOverview";
import { CacheHitChart } from "./CacheHitChart";
import { UsageByModelChart } from "./UsageByModelChart";
import { UsageModelTable } from "./UsageModelTable";

interface UsageOverviewViewProps {
  repoIds: Id<"githubRepos">[];
  range: TimeRange;
  now: number;
  title: string;
}

/**
 * The Usage tab: totals, cache hit rate and spend-over-time charts and per-model table from one
 * `usage.summary` subscription, plus PRs merged from the Impact tab's query
 * (same args, so the cache shares it). "All time" has no fixed bucket count,
 * so it shows totals and the table but no chart.
 */
export function UsageOverviewView({
  repoIds,
  range,
  now,
  title,
}: UsageOverviewViewProps) {
  const bucket = range === "24h" ? "hour" : "day";
  const bucketMs = bucket === "hour" ? HOUR_MS : DAY_MS;
  const startTime = getStartTime(range, now) ?? 0;
  const endTime = now + bucketMs;
  const tzOffsetMinutes = new Date().getTimezoneOffset();

  const summary = useQuery(api.usage.summary, {
    repoIds,
    startTime,
    endTime,
    bucket,
    tzOffsetMinutes,
  });
  const impactStats = useQuery(api.analytics.getImpactStats, {
    repoIds,
    startTime: getStartTime(range, now),
    previousStartTime: getPreviousStartTime(range, now),
  });

  if (summary === undefined || impactStats === undefined) {
    return (
      <section className="flex flex-col gap-3 px-4">
        <h3 className="text-sm font-medium text-foreground">{title}</h3>
        <CenteredSpinner label="Loading usage" />
      </section>
    );
  }

  if (summary.totals.completions === 0) {
    return (
      <SettingsSection title={title} bodyVariant="list">
        <SettingsEmptyState
          icon={IconChartBarOff}
          title="No usage in this range"
          description="Nothing ran in this range. Widen it to see spend."
        />
      </SettingsSection>
    );
  }

  const starts =
    range === "all"
      ? []
      : bucketStartsBetween(
          startTime,
          endTime,
          bucketMs,
          tzOffsetMinutes * 60_000,
        );

  return (
    <>
      <UsageOverview
        title={title}
        totals={summary.totals}
        prsMerged={impactStats.prsMerged}
      />
      {starts.length > 0 ? (
        <>
          <CacheHitChart
            buckets={summary.buckets}
            starts={starts}
            bucket={bucket}
          />
          <UsageByModelChart
            buckets={summary.buckets}
            starts={starts}
            bucket={bucket}
          />
        </>
      ) : null}
      <UsageModelTable
        rows={summary.byModel}
        totalCostUsd={summary.totals.costUsd}
      />
    </>
  );
}
