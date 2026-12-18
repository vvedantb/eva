import { api, type Id } from "@eva/backend";
import dayjs from "@eva/shared/dates";
import { formatDurationMs, formatDurationMsShort } from "@eva/shared/duration";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { getStartTime, TIME_RANGE_LABELS, type TimeRange } from "@eva/shared/statsRange";
import { formatCost, formatTokens } from "@eva/shared/usageFormat";
import { groupRuns, labelFor, logTotals, usageOf, type LogCostFields, type RunGroup } from "@eva/shared/usageLogs";
import { IconFileOff } from "@tabler/icons-react-native";
import { SettingsEmptyState, SettingsSection } from "@vvedantb/native-ui/layout";
import { CenteredSpinner } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

type Completion = LogCostFields & { _id: string; entityTitle: string; createdAt: number };

/**
 * The web Stats page's Runs tab: every completion (`logs.list`) for the
 * picked apps and range, filtered by title or project, as the period's spend
 * over two sections: one group per project, then one per type for runs
 * outside a project. Each completion shows its model, time and cost.
 */
export function RunsList({
  repoIds,
  range,
  now,
  query,
}: {
  repoIds: Id<"githubRepos">[];
  range: TimeRange;
  now: number;
  query: string;
}) {
  const startTime = getStartTime(range, now) ?? undefined;
  const result = useQuery(api.logs.list, { repoIds, startTime });
  const needle = query.toLowerCase().trim();
  const title = TIME_RANGE_LABELS[range];
  if (result === undefined) return <CenteredSpinner label="Loading runs" />;
  const titles = new Map(result.projects.map((project) => [String(project._id), project.title]));
  const projectTitle = (projectId: string) => titles.get(projectId) ?? "Deleted project";
  const shown = needle
    ? result.logs.filter(
        (log) => log.entityTitle.toLowerCase().includes(needle) || (log.projectId !== undefined && projectTitle(log.projectId).toLowerCase().includes(needle)),
      )
    : result.logs;
  if (shown.length === 0) return <EmptyLedger title={title} description="Nothing ran in this range. Widen it or clear search." empty="No runs" />;
  const { projects, other } = groupRuns(shown, projectTitle);
  return <Ledger title={title} logs={shown} sections={[{ title: "Projects", groups: projects, showType: true }, { title: "Not in a project", groups: other, showType: false }]} />;
}

function EmptyLedger({ title, empty, description }: { title: string; empty: string; description: string }) {
  return (
    <SettingsSection title={title} bodyVariant="list">
      <SettingsEmptyState icon={IconFileOff} title={empty} description={description} />
    </SettingsSection>
  );
}

function Ledger<Log extends Completion>({
  title,
  logs,
  sections,
}: {
  title: string;
  logs: Log[];
  sections: Array<{ title: string; groups: RunGroup<Log>[]; showType: boolean }>;
}) {
  const theme = EVA_THEME[useScheme()];
  const totals = logTotals(logs);
  return (
    <View className="gap-6">
      <View className="gap-1 px-4">
        <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
          {title}
        </Text>
        <Text className="font-instrument-sans-medium text-3xl" style={{ color: theme.foreground, fontWeight: "500", fontVariant: ["tabular-nums"] }}>
          {formatCost(totals.totalCost)}
        </Text>
        <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
          {[formatDurationMs(totals.totalDuration), `${formatTokens(totals.totalInput)} in`, `${formatTokens(totals.totalOutput)} out`].join(" · ")}
        </Text>
      </View>
      {sections.map((section) =>
        section.groups.length === 0 ? null : (
          <View key={section.title} className="gap-4">
            <View className="flex-row items-baseline justify-between gap-4 px-4">
              <Text className="font-instrument-sans-medium text-base" style={{ color: theme.foreground, fontWeight: "500" }}>
                {section.title}
              </Text>
              <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
                {formatCost(section.groups.reduce((sum, group) => sum + group.total, 0))}
              </Text>
            </View>
            {section.groups.map((group) => (
              <SettingsSection
                key={group.key}
                title={group.title}
                description={group.logs.length === 1 ? "1 completion" : `${group.logs.length} completions`}
                action={
                  <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
                    {formatCost(group.total)}
                  </Text>
                }
                bodyVariant="list"
              >
                {group.logs.map((log) => (
                  <CompletionRow key={log._id} log={log} showType={section.showType} />
                ))}
              </SettingsSection>
            ))}
          </View>
        ),
      )}
    </View>
  );
}

function CompletionRow({ log, showType }: { log: Completion; showType: boolean }) {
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
