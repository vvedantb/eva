import { api, type Id } from "@eva/backend";
import { formatDurationCompactMs } from "@eva/shared/duration";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  DAY_MS,
  getPreviousStartTime,
  getStartTime,
  HOURS_SAVED_PER_TASK,
  sessionPrRate,
  trendPercent,
  type TimeRange,
} from "@eva/shared/statsRange";
import {
  IconBrandGithub,
  IconChevronDown,
  IconChecklist,
  IconClockBolt,
  IconClockHour4,
  IconGitMerge,
  IconGitPullRequest,
  IconLayoutGrid,
  IconPercentage,
  IconTargetArrow,
  type IconProps,
} from "@tabler/icons-react-native";
import { CenteredSpinner, SheetRow } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { useState, type ComponentType, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { FooterSheet } from "@/chat/ComposerFooter";
import { useNow } from "@/ui/clock";
import { RepoLogo } from "@/ui/RepoLogo";
import { repoName } from "@/ui/RepoPicker";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { useScheme } from "@/ui/theme";

const RANGES: ReadonlyArray<{ value: TimeRange; label: string }> = [
  { value: "7d", label: "7d" },
  { value: "30d", label: "30d" },
  { value: "90d", label: "90d" },
  { value: "all", label: "All" },
];

/**
 * The web Stats page (`StatsClient`) for every app or one: the range (7d,
 * 30d, 90d, All; 30 days first, as the web), the KPIs with their change
 * against the window before, Estimated Hours Saved, Session to PR and Top
 * contributors. The web's charts (heatmap, PRs over time, merge share,
 * activity timeline) are not drawn on the phone.
 */
export function StatsSection() {
  const repos = useQuery(api.githubRepos.list, {});
  const [appId, setAppId] = useState<Id<"githubRepos"> | "all">("all");
  const [range, setRange] = useState<TimeRange>("30d");
  const [picking, setPicking] = useState(false);
  const today = useNow(DAY_MS);
  const theme = EVA_THEME[useScheme()];
  const app = appId === "all" ? undefined : repos?.find((repo) => repo._id === appId);
  const repoIds = repos === undefined ? undefined : app ? [app._id] : repos.map((repo) => repo._id);
  const startTime = getStartTime(range, today);
  const stats = useQuery(
    api.analytics.getImpactStats,
    repoIds ? { repoIds, startTime, previousStartTime: getPreviousStartTime(range, today) } : "skip",
  );
  const leaderboard = useQuery(api.analytics.getLeaderboard, repoIds ? { repoIds, startTime } : "skip");

  return (
    <View className="flex-1">
      <View className="gap-2 px-4 pb-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`App: ${app ? repoName(app) : "All apps"}`}
          onPress={() => setPicking(true)}
          className="min-h-11 flex-row items-center gap-1.5 self-start active:opacity-70"
        >
          {app ? (
            <RepoLogo logoUrl={app.logoUrl} size={18} fallback={<IconBrandGithub size={18} color={theme.mutedForeground} />} />
          ) : (
            <IconLayoutGrid size={18} color={theme.mutedForeground} />
          )}
          <Text className="font-instrument-sans-medium text-base" style={{ color: theme.foreground, fontWeight: "500" }}>
            {app ? repoName(app) : "All apps"}
          </Text>
          <IconChevronDown size={14} color={theme.mutedForeground} />
        </Pressable>
        <SegmentedTabs value={range} options={RANGES} onChange={setRange} />
      </View>
      {stats === undefined || leaderboard === undefined ? (
        <CenteredSpinner label="Loading stats" />
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120, gap: 12 }}>
          <View className="flex-row flex-wrap gap-3">
            <Kpi icon={IconGitPullRequest} label="PRs Shipped" value={String(stats.prsShipped)} trend={"prevPrsShipped" in stats ? trendPercent(stats.prsShipped, stats.prevPrsShipped) : null} />
            <Kpi
              icon={IconPercentage}
              label="Cook Rate"
              value={`${stats.shipRate}%`}
              subtitle={`${stats.tasksCompleted} of ${stats.tasksRan} settled tasks`}
              trend={"prevShipRate" in stats ? trendPercent(stats.shipRate, stats.prevShipRate) : null}
            />
            <Kpi
              icon={IconChecklist}
              label="Tasks Completed"
              value={String(stats.tasksCompleted)}
              trend={"prevTasksCompleted" in stats ? trendPercent(stats.tasksCompleted, stats.prevTasksCompleted) : null}
            />
            <Kpi
              icon={IconGitMerge}
              label="PRs Merged"
              value={String(stats.prsMerged)}
              subtitle={`${stats.mergeRate}% of session PRs merged`}
              trend={"prevPrsMerged" in stats ? trendPercent(stats.prsMerged, stats.prevPrsMerged) : null}
            />
            <Kpi
              icon={IconClockBolt}
              label="Median Time to PR"
              value={stats.medianTimeToPrMs === undefined ? "—" : formatDurationCompactMs(stats.medianTimeToPrMs)}
              subtitle="task created to PR opened"
              trend={null}
            />
            <Kpi
              icon={IconTargetArrow}
              label="First-Try Rate"
              value={`${stats.firstTryRate}%`}
              subtitle="tasks done in one run"
              trend={"prevFirstTryRate" in stats ? trendPercent(stats.firstTryRate, stats.prevFirstTryRate) : null}
            />
          </View>
          <Kpi
            icon={IconClockHour4}
            label="Estimated Hours Saved"
            value={`${stats.tasksCompleted * HOURS_SAVED_PER_TASK}h`}
            subtitle={`est. ${HOURS_SAVED_PER_TASK}h saved per completed task · agent worked ${formatDurationCompactMs(stats.agentWorkMs)}`}
            trend={null}
            wide
          />
          <Card title="Session to PR">
            <Bar label="Sessions Created" value={stats.totalSessions} share={1} />
            <Bar label="PRs Opened" value={stats.sessionsWithPr} share={stats.totalSessions > 0 ? stats.sessionsWithPr / stats.totalSessions : 0} />
            <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
              Session PR rate:{" "}
              <Text style={{ color: theme.foreground, fontWeight: "700" }}>{sessionPrRate(stats.totalSessions, stats.sessionsWithPr)}%</Text>
            </Text>
          </Card>
          <Card title="Top contributors">
            {leaderboard.length === 0 ? (
              <Text className="font-instrument-sans py-6 text-center text-sm" style={{ color: theme.mutedForeground }}>
                No activity yet
              </Text>
            ) : (
              leaderboard.map((entry) => (
                <View key={entry.userId} className="flex-row items-center justify-between gap-3 py-1">
                  <Text numberOfLines={1} className="font-instrument-sans-medium shrink text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
                    {entry.fullName || "Unknown User"}
                  </Text>
                  <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
                    {entry.prsCreated} PRs · {entry.tasksCompleted} tasks
                  </Text>
                </View>
              ))
            )}
          </Card>
        </ScrollView>
      )}
      <FooterSheet open={picking} onOpenChange={setPicking} title="App">
        <SheetRow
          icon={IconLayoutGrid}
          title="All apps"
          active={appId === "all"}
          onPress={() => {
            setAppId("all");
            setPicking(false);
          }}
        />
        {(repos ?? []).map((repo) => (
          <SheetRow
            key={repo._id}
            icon={IconBrandGithub}
            leading={repo.logoUrl ? <RepoLogo logoUrl={repo.logoUrl} size={22} /> : undefined}
            title={repoName(repo)}
            active={repo._id === appId}
            onPress={() => {
              setAppId(repo._id);
              setPicking(false);
            }}
          />
        ))}
      </FooterSheet>
    </View>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  subtitle,
  trend,
  wide = false,
}: {
  icon: ComponentType<IconProps>;
  label: string;
  value: string;
  subtitle?: string;
  trend: number | null;
  wide?: boolean;
}) {
  const theme = EVA_THEME[useScheme()];
  const trendColor = trend === null || trend === 0 ? theme.mutedForeground : trend > 0 ? theme.success : theme.destructive;
  return (
    <View className="gap-1 rounded-2xl p-4" style={{ backgroundColor: theme.card, width: wide ? "100%" : "47.5%" }}>
      <View className="flex-row items-center gap-1.5">
        <Icon size={14} color={theme.mutedForeground} />
        <Text numberOfLines={1} className="font-instrument-sans shrink text-xs" style={{ color: theme.mutedForeground }}>
          {label}
        </Text>
      </View>
      <View className="flex-row items-baseline gap-2">
        <Text className="font-instrument-sans-semibold text-2xl" style={{ color: theme.foreground, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
          {value}
        </Text>
        {trend === null ? null : (
          <Text className="font-instrument-sans-medium text-xs" style={{ color: trendColor, fontWeight: "500", fontVariant: ["tabular-nums"] }}>
            {trend > 0 ? `+${trend}%` : `${trend}%`}
          </Text>
        )}
      </View>
      {subtitle ? (
        <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="gap-3 rounded-2xl p-4" style={{ backgroundColor: theme.card }}>
      <Text className="font-instrument-sans-semibold text-base" style={{ color: theme.foreground, fontWeight: "600" }}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function Bar({ label, value, share }: { label: string; value: number; share: number }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="gap-1">
      <View className="flex-row justify-between">
        <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
          {label}
        </Text>
        <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500", fontVariant: ["tabular-nums"] }}>
          {value}
        </Text>
      </View>
      <View className="h-2 overflow-hidden rounded-full" style={{ backgroundColor: theme.muted }}>
        <View className="h-full rounded-full" style={{ width: `${Math.round(share * 100)}%`, backgroundColor: theme.primary }} />
      </View>
    </View>
  );
}
