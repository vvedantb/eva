import { api, type Id } from "@eva/backend";
import dayjs from "@eva/shared/dates";
import { formatDurationMs, formatDurationMsShort } from "@eva/shared/duration";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { pickRunGroup, runGroupSections, RUNS_PAGE_SIZE, useRunsPage, type RunGroupEntry } from "@eva/shared/runsPage";
import { getStartTime, TIME_RANGE_LABELS, type TimeRange } from "@eva/shared/statsRange";
import { formatCost, formatTokens } from "@eva/shared/usageFormat";
import { labelFor, usageOf, type LogCostFields } from "@eva/shared/usageLogs";
import { IconChevronLeft, IconChevronRight, IconFileOff } from "@tabler/icons-react-native";
import { SettingsEmptyState, SettingsSection } from "@vvedantb/native-ui/layout";
import { Button, CenteredSpinner, Input } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

/**
 * The web Stats page's Runs tab: the period's spend over the groups (one per
 * project, then one per type outside a project, `logs.runGroups`). Tapping a
 * group opens its runs newest first, `RUNS_PAGE_SIZE` at a time with Show
 * more (`logs.runsPage`), searchable by title on the server.
 */
export function RunsList({ repoIds, range, now }: { repoIds: Id<"githubRepos">[]; range: TimeRange; now: number }) {
  const theme = EVA_THEME[useScheme()];
  const startTime = getStartTime(range, now) ?? undefined;
  const groups = useQuery(api.logs.runGroups, { repoIds, startTime });
  const [openKey, setOpenKey] = useState<string | null>(null);
  const title = TIME_RANGE_LABELS[range];
  if (groups === undefined) return <CenteredSpinner label="Loading runs" />;
  if (groups.totals.completions === 0) {
    return (
      <SettingsSection title={title} bodyVariant="list">
        <SettingsEmptyState icon={IconFileOff} title="No runs" description="Nothing ran in this range. Widen it to see runs." />
      </SettingsSection>
    );
  }
  const sections = runGroupSections(groups);
  const open = openKey === null ? undefined : pickRunGroup(sections.flatMap((section) => section.entries), openKey);
  if (open) {
    return <GroupRuns key={open.key} repoIds={repoIds} startTime={startTime} group={open} onBack={() => setOpenKey(null)} />;
  }
  return (
    <View className="gap-6">
      <View className="gap-1 px-4">
        <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
          {title}
        </Text>
        <Text className="font-instrument-sans-medium text-3xl" style={{ color: theme.foreground, fontWeight: "500", fontVariant: ["tabular-nums"] }}>
          {formatCost(groups.totals.costUsd)}
        </Text>
        <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
          {[formatDurationMs(groups.totals.durationMs), `${formatTokens(groups.totals.inputTokens)} in`, `${formatTokens(groups.totals.outputTokens)} out`].join(" · ")}
        </Text>
      </View>
      {sections.map((section) => (
        <SettingsSection key={section.title} title={section.title} bodyVariant="list">
          {section.entries.map((entry) => (
            <Pressable
              key={entry.key}
              accessibilityRole="button"
              onPress={() => setOpenKey(entry.key)}
              className="min-h-14 flex-row items-center gap-3 px-4 py-2 active:opacity-70"
            >
              <View className="min-w-0 flex-1">
                <Text numberOfLines={1} className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
                  {entry.title}
                </Text>
                <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                  {completionsLabel(entry.completions)}
                </Text>
              </View>
              <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
                {formatCost(entry.costUsd)}
              </Text>
              <IconChevronRight size={16} color={theme.mutedForeground} />
            </Pressable>
          ))}
        </SettingsSection>
      ))}
    </View>
  );
}

function completionsLabel(count: number) {
  return count === 1 ? "1 completion" : `${count.toLocaleString("en-GB")} completions`;
}

function GroupRuns({
  repoIds,
  startTime,
  group,
  onBack,
}: {
  repoIds: Id<"githubRepos">[];
  startTime: number | undefined;
  group: RunGroupEntry;
  onBack: () => void;
}) {
  const theme = EVA_THEME[useScheme()];
  const [query, setQuery] = useState("");
  const { results, status, loadMore } = useRunsPage({ repoIds, startTime, group: group.ref, search: query });
  return (
    <View className="gap-4">
      <Pressable accessibilityRole="button" onPress={onBack} className="min-h-11 flex-row items-center gap-1 self-start px-2 active:opacity-70">
        <IconChevronLeft size={16} color={theme.mutedForeground} />
        <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
          All groups
        </Text>
      </Pressable>
      <Input accessibilityLabel="Search" placeholder="Search" value={query} onChangeText={setQuery} />
      <SettingsSection
        title={group.title}
        description={completionsLabel(group.completions)}
        action={
          <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
            {formatCost(group.costUsd)}
          </Text>
        }
        bodyVariant="list"
      >
        {status === "LoadingFirstPage" ? (
          <CenteredSpinner label="Loading runs" />
        ) : results.length === 0 ? (
          <SettingsEmptyState icon={IconFileOff} title="No matching runs" description="Clear search to see every run in this group." />
        ) : (
          results.map((log) => <CompletionRow key={log._id} log={log} showType={group.ref.kind === "project"} />)
        )}
      </SettingsSection>
      {status === "CanLoadMore" || status === "LoadingMore" ? (
        <Button size="sm" variant="secondary" fullWidth={false} disabled={status === "LoadingMore"} onPress={() => loadMore(RUNS_PAGE_SIZE)}>
          {status === "LoadingMore" ? "Loading" : "Show more"}
        </Button>
      ) : null}
    </View>
  );
}

function CompletionRow({ log, showType }: { log: LogCostFields & { entityTitle: string; createdAt: number }; showType: boolean }) {
  const theme = EVA_THEME[useScheme()];
  const usage = usageOf(log);
  const meta = [
    showType ? labelFor(log.entityType) : null,
    usage.model === "-" ? null : usage.model,
    usage.durationMs > 0 ? formatDurationMsShort(usage.durationMs) : null,
    dayjs(log.createdAt).format("D MMM, HH:mm"),
  ].filter((part): part is string => part !== null);
  return (
    <View className="min-h-14 flex-row items-center gap-3 px-4 py-2">
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
          {log.entityTitle}
        </Text>
        <Text numberOfLines={1} className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
          {meta.join(" · ")}
        </Text>
      </View>
      <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
        {formatCost(usage.costUsd)}
      </Text>
    </View>
  );
}
