import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { DAY_MS, getStartTime, HOUR_MS, TIME_RANGE_LABELS, TIME_RANGES, type TimeRange } from "@eva/shared/statsRange";
import { formatCost, formatTokens, sharePercent, usageOverviewNotes } from "@eva/shared/usageFormat";
import { IconChartBarOff, IconVariable } from "@tabler/icons-react-native";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsEmptyState, SettingsSection } from "@vvedantb/native-ui/layout";
import { CenteredSpinner, Input, PillTabs } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { useState } from "react";
import { Text, View } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { UsageLedger } from "@/settings/UsageLedger";
import { RepoPicker, useRepoParam } from "@/ui/RepoPicker";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { useScheme } from "@/ui/theme";

type LogView = "overview" | "type" | "project";

const LOG_VIEWS: ReadonlyArray<{ value: LogView; label: string }> = [
  { value: "overview", label: "Overview" },
  { value: "type", label: "Type" },
  { value: "project", label: "Project" },
];

/**
 * An app's Settings → Usage, as the web Overview tab: the range (24 hours to
 * all time), then the period's spend, cache savings, completions and token
 * counts (`usage.summary`), its footnotes, and spend by model with each
 * model's share; Type and Project, the completion ledger as the web's tabs:
 * the period's spend, then each type's (or project's) completions with their
 * model, time and cost, searchable by title. The web's spend chart is not here.
 */
export default function UsageSettingsScreen() {
  const { repos, repo, setRepo } = useRepoParam();
  const [range, setRange] = useState<TimeRange>("7d");
  const [view, setView] = useState<LogView>("overview");
  const [query, setQuery] = useState("");
  const progress = useSharedValue(TIME_RANGES.indexOf(range));
  const [now] = useState(() => Date.now());
  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Usage" fallbackHref="/settings" />
      {repos === undefined ? (
        <CenteredSpinner label="Loading apps" />
      ) : !repo ? (
        <SettingsEmptyState icon={IconVariable} title="No repos" />
      ) : (
        <ScreenContainer>
          <View className="gap-6">
            <RepoPicker repos={repos} value={repo} onChange={setRepo} />
            <PillTabs
              options={TIME_RANGES.map((id) => ({ id, label: TIME_RANGE_LABELS[id] }))}
              value={range}
              onChange={(next: string) => {
                const picked = TIME_RANGES.find((option) => option === next);
                if (picked) setRange(picked);
              }}
              progress={progress}
            />
            <SegmentedTabs value={view} options={LOG_VIEWS} onChange={setView} />
            {view === "overview" ? null : <Input accessibilityLabel="Search" placeholder="Search" value={query} onChangeText={setQuery} />}
            {view === "overview" ? (
              <UsageOverview key={`${repo._id}-${range}`} repoId={repo._id} range={range} now={now} />
            ) : (
              <UsageLedger key={`${repo._id}-${range}-${view}`} repoId={repo._id} range={range} now={now} byProject={view === "project"} query={query} />
            )}
          </View>
        </ScreenContainer>
      )}
    </View>
  );
}

function UsageOverview({ repoId, range, now }: { repoId: Id<"githubRepos">; range: TimeRange; now: number }) {
  const theme = EVA_THEME[useScheme()];
  const bucket = range === "24h" ? "hour" : "day";
  const summary = useQuery(api.usage.summary, {
    repoId,
    startTime: getStartTime(range, now) ?? 0,
    endTime: now + (bucket === "hour" ? HOUR_MS : DAY_MS),
    bucket,
    tzOffsetMinutes: new Date().getTimezoneOffset(),
  });
  const title = TIME_RANGE_LABELS[range];
  if (summary === undefined) return <CenteredSpinner label="Loading usage" />;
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
              <Text className="font-instrument-sans-semibold text-lg" style={{ color: theme.foreground, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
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
