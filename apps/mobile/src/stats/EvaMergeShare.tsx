import { api, type Id } from "@eva/backend";
import dayjs from "@eva/shared/dates";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { CHART_SERIES_COLORS } from "@eva/shared/statsCharts";
import { CenteredSpinner } from "@vvedantb/native-ui/primitives";
import { useAction } from "convex/react";
import { Text } from "react-native";
import { useActionResult } from "@/reviews/useActionResult";
import { useScheme } from "@/ui/theme";
import { StatsChart } from "./StatsChart";

/**
 * The web's "Merged by Eva" chart: the share of merged PRs that Eva opened
 * per bucket, from GitHub (`github.getEvaMergeShare`). A bucket GitHub did not
 * cover, or with no merged PRs, leaves a gap.
 */
export function EvaMergeShare({
  repoIds,
  startTime,
  endTime,
  bucketSizeMs,
}: {
  repoIds: Id<"githubRepos">[];
  startTime: number;
  endTime: number;
  bucketSizeMs: number;
}) {
  const theme = EVA_THEME[useScheme()];
  const getEvaMergeShare = useAction(api.github.getEvaMergeShare);
  const { state } = useActionResult(
    `${repoIds.join(",")}:${startTime}:${endTime}:${bucketSizeMs}`,
    (force) => getEvaMergeShare({ repoIds, startTime, endTime, bucketSizeMs, force }),
    "Couldn't load merged PRs from GitHub",
  );
  if (state.status === "loading") return <CenteredSpinner label="Loading merged PRs" />;
  if (state.status === "error") {
    return (
      <Text className="font-instrument-sans py-6 text-center text-sm" style={{ color: theme.destructive }}>
        {state.message}
      </Text>
    );
  }
  const buckets = state.data;
  return (
    <StatsChart
      series={[
        {
          label: "Merged by Eva",
          color: CHART_SERIES_COLORS[0],
          data: buckets.map((bucket) =>
            bucket.covered && bucket.totalMerged > 0 ? Math.round((bucket.evaMerged / bucket.totalMerged) * 100) : null,
          ),
        },
      ]}
      labels={buckets.map((bucket) => dayjs(bucket.date).format("D MMM"))}
      yMax={100}
      formatY={(value) => `${Math.round(value)}%`}
    />
  );
}
