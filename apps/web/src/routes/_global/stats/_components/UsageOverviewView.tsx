import type { Id } from "@eva/backend";
import { useUsageOverview } from "@eva/shared/usageOverview";
import {
  CenteredSpinner,
  SettingsSection,
  SettingsEmptyState,
} from "@vvedantb/ui";
import { IconChartBarOff } from "@vvedantb/ui/icons";
import type { TimeRange } from "@/lib/components/analytics/timeRange";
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
 * All time shows totals and the per-model table without a time series.
 */
export function UsageOverviewView({
  repoIds,
  range,
  now,
  title,
}: UsageOverviewViewProps) {
  const { summary, prsMerged, bucket, bucketMs, startTime, endTime, tzOffsetMinutes } =
    useUsageOverview(repoIds, range, now);

  if (summary === undefined || prsMerged === undefined) {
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
        prsMerged={prsMerged}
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
