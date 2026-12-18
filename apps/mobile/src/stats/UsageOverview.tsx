import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { DAY_MS, getPreviousStartTime, getStartTime, HOUR_MS, TIME_RANGE_LABELS, type TimeRange } from "@eva/shared/statsRange";
import { formatCost, formatCostPerMergedPr, formatTokens, sharePercent, usageOverviewNotes } from "@eva/shared/usageFormat";
import { IconChartBarOff } from "@tabler/icons-react-native";
import { SettingsEmptyState, SettingsSection } from "@vvedantb/native-ui/layout";
import { CenteredSpinner } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

/**
 * The web Stats page's Usage tab: the period's spend, cost per merged PR,
 * cache savings, completions and token counts (`usage.summary`), its
 * footnotes, and spend by model with each model's share. The web's spend
 * chart is not here.
 */
export function UsageOverview({ repoIds, range, now }: { repoIds: Id<"githubRepos">[]; range: TimeRange; now: number }) {
  const theme = EVA_THEME[useScheme()];
  const bucket = range === "24h" ? "hour" : "day";
  const summary = useQuery(api.usage.summary, {
    repoIds,
    startTime: getStartTime(range, now) ?? 0,
    endTime: now + (bucket === "hour" ? HOUR_MS : DAY_MS),
    bucket,
    tzOffsetMinutes: new Date().getTimezoneOffset(),
  });
  const impact = useQuery(api.analytics.getImpactStats, {
    repoIds,
    startTime: getStartTime(range, now),
    previousStartTime: getPreviousStartTime(range, now),
  });
  const title = TIME_RANGE_LABELS[range];
  if (summary === undefined || impact === undefined) return <CenteredSpinner label="Loading usage" />;
  if (summary.totals.completions === 0) {
    return (
      <SettingsSection title={title} bodyVariant="list">
        <SettingsEmptyState icon={IconChartBarOff} title="No usage in this range" description="Nothing ran in this range. Widen it to see spend." />
      </SettingsSection>
    );
  }
  const { totals } = summary;
  const figures = [
    { label: "Spend", value: formatCost(totals.costUsd), note: "API-equivalent cost in USD" },
    { label: "Cost per merged PR", value: formatCostPerMergedPr(totals.costUsd, impact.prsMerged), note: `${impact.prsMerged} PRs merged` },
    { label: "Cache savings", value: formatCost(totals.cacheSavingsUsd), note: "Versus paying the input rate on cache reads" },
    { label: "Completions", value: totals.completions.toLocaleString("en-GB") },
    { label: "Input tokens", value: formatTokens(totals.inputTokens) },
    { label: "Output tokens", value: formatTokens(totals.outputTokens) },
    { label: "Cache reads", value: formatTokens(totals.cacheReadTokens) },
  ];
  const notes = usageOverviewNotes(totals, summary.truncated);
  return (
    <View className="gap-6">
      <SettingsSection title={title}>
        <View className="flex-row flex-wrap gap-y-4">
          {figures.map((figure) => (
            <View key={figure.label} className="w-1/2 gap-0.5 pr-2">
              <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                {figure.label}
              </Text>
              <Text className="font-instrument-sans-medium text-lg" style={{ color: theme.foreground, fontWeight: "500", fontVariant: ["tabular-nums"] }}>
                {figure.value}
              </Text>
              {figure.note ? (
                <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                  {figure.note}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
        {notes.length > 0 ? (
          <Text className="font-instrument-sans mt-3 text-xs" style={{ color: theme.mutedForeground }}>
            {notes.join(" ")}
          </Text>
        ) : null}
      </SettingsSection>
      <SettingsSection title="By model" bodyVariant="list">
        {summary.byModel.map((row) => (
          <View key={row.model} className="min-h-14 flex-row items-center gap-3 px-4 py-2">
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
                {row.model}
              </Text>
              <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
                {`${formatTokens(row.inputTokens)} in · ${formatTokens(row.outputTokens)} out · ${row.completions.toLocaleString("en-GB")} completions${row.unpricedCompletions > 0 ? " · unpriced" : ""}`}
              </Text>
            </View>
            <View className="items-end">
              <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500", fontVariant: ["tabular-nums"] }}>
                {formatCost(row.costUsd)}
              </Text>
              <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
                {`${sharePercent(row.costUsd, totals.costUsd)}%`}
              </Text>
            </View>
          </View>
        ))}
      </SettingsSection>
    </View>
  );
}
