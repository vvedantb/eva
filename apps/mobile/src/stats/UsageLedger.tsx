import { api, type Id } from "@eva/backend";
import dayjs from "@eva/shared/dates";
import { formatDurationMs, formatDurationMsShort } from "@eva/shared/duration";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { getStartTime, TIME_RANGE_LABELS, type TimeRange } from "@eva/shared/statsRange";
import { formatCost, formatTokens, parseResultEvent } from "@eva/shared/usageFormat";
import { groupLogsByType, labelFor, logTotals, usageOf, type LogCostFields } from "@eva/shared/usageLogs";
import { IconFileOff } from "@tabler/icons-react-native";
import { SettingsEmptyState, SettingsSection } from "@vvedantb/native-ui/layout";
import { CenteredSpinner } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

type Completion = LogCostFields & { _id: string; entityTitle: string; createdAt: number };

/**
 * The web Stats page's By type and By project tabs: the completion ledger
 * (`logs.list`, `logs.listByProject`) for the picked apps and range, filtered by title,
 * as the period's spend over one section per type (spend first) or per
 * project, each completion with its type, model, time and cost.
 */
export function UsageLedger({
  repoIds,
  range,
  now,
  byProject,
  query,
}: {
  repoIds: Id<"githubRepos">[];
  range: TimeRange;
  now: number;
  byProject: boolean;
  query: string;
}) {
  const startTime = getStartTime(range, now) ?? undefined;
  const logs = useQuery(api.logs.list, byProject ? "skip" : { repoIds, startTime });
  const projectLogs = useQuery(api.logs.listByProject, byProject ? { repoIds, startTime } : "skip");
  const needle = query.toLowerCase().trim();
  const title = TIME_RANGE_LABELS[range];
  if (byProject) {
    if (projectLogs === undefined) return <CenteredSpinner label="Loading logs" />;
    const groups = projectLogs
      .flatMap((group) => {
        const shown = needle
          ? group.logs.filter((log) => log.entityTitle.toLowerCase().includes(needle) || group.projectTitle.toLowerCase().includes(needle))
          : group.logs;
        if (shown.length === 0) return [];
        const total = shown.reduce((sum, log) => sum + parseResultEvent(log.rawResultEvent).costUsd, 0);
        return [{ key: String(group.projectId), title: group.projectTitle, logs: shown, total }];
      })
      .sort((a, b) => b.total - a.total);
    if (groups.length === 0) return <EmptyLedger title={title} description="Nothing was billed to a project in this range." empty="No project spending" />;
    return <Ledger title={title} logs={groups.flatMap((group) => group.logs)} groups={groups} showType />;
  }
  if (logs === undefined) return <CenteredSpinner label="Loading logs" />;
  const shown = needle ? logs.filter((log) => log.entityTitle.toLowerCase().includes(needle)) : logs;
  if (shown.length === 0) return <EmptyLedger title={title} description="Nothing ran in this range. Widen it or clear search." empty="No completions logged" />;
  const groups = groupLogsByType(shown).map((group) => ({ key: group.type, title: labelFor(group.type), logs: group.logs, total: group.total }));
  return <Ledger title={title} logs={shown} groups={groups} showType={false} />;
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
  groups,
  showType,
}: {
  title: string;
  logs: Log[];
  groups: Array<{ key: string; title: string; logs: Log[]; total: number }>;
  showType: boolean;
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
      {groups.map((group) => (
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
            <CompletionRow key={log._id} log={log} showType={showType} />
          ))}
        </SettingsSection>
      ))}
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
