import { api, type Doc } from "@eva/backend";
import { automationRunTone, automationWhenText, canRunByHand, isAutomationRunActive, type AutomationRun } from "@eva/shared/automations";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { useAutomationHistory, useHasActiveRun } from "@eva/shared/automationRuns";
import { formatDuration } from "@eva/shared/duration";
import { IconChevronDown, IconChevronRight, IconGitPullRequest, IconPlayerPlay, IconPlayerStop, IconRobot } from "@vvedantb/native-ui/icons";
import { StackPageHeader } from "@vvedantb/native-ui/layout";
import { Markdown } from "@vvedantb/native-ui/markdown";
import { Badge, Button, CenteredSpinner, EmptyState } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AutomationSettings } from "@/automations/AutomationSettings";
import { FindingsList } from "@/automations/FindingsList";
import { useOpenPr } from "@/reviews/PullRequestsSheet";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { SwitchRow } from "@/ui/SwitchRow";
import { TimeAgo } from "@/ui/TimeAgo";
import { useScheme } from "@/ui/theme";
import { RunEmail } from "@/automations/RunEmail";
import { RunVideo } from "@/automations/RunVideo";
import { LiveActivityStatus } from "@/chat/AssistantMessage";
import { useStreamingActivity } from "@/chat/useStreamingActivity";
import { switchScreenTab } from "@/ui/screenTabs";
import { goBackOrShowSection } from "@/ui/sectionIndex";

type Tab = "runs" | "settings";

const TABS: ReadonlyArray<{ value: Tab; label: string }> = [
  { value: "runs", label: "Runs" },
  { value: "settings", label: "Settings" },
];

export default function AutomationScreen() {
  const params = useLocalSearchParams<{ automationId: string; repo?: string; tab: string }>();
  const router = useRouter();
  const tab: Tab = params.tab === "settings" ? "settings" : "runs";
  const insets = useSafeAreaInsets();
  const theme = EVA_THEME[useScheme()];
  const repos = useQuery(api.githubRepos.list, {});
  const repo = repos?.find((candidate) => candidate._id === params.repo);
  const automations = useQuery(api.automations.list, repo ? { repoId: repo._id } : "skip");
  const automation = automations?.find((candidate) => candidate._id === params.automationId);
  const { runs, loadingMore, showOlder } = useAutomationHistory(tab === "runs" ? automation?._id : undefined);
  const active = useHasActiveRun(automation);
  const update = useMutation(api.automations.update);
  const runNow = useMutation(api.automations.runNow);
  const [starting, setStarting] = useState(false);

  const leave = () => goBackOrShowSection(router, { tab: "more", section: "automations" });
  const header = <StackPageHeader title={automation?.title ?? "Automation"} onBack={leave} />;
  if (!automation || !repo) {
    const missing = repos !== undefined && (!repo || automations !== undefined);
    return (
      <View className="flex-1">
        {header}
        {missing ? (
          <EmptyState icon={IconRobot} title="Automation not found" description="It was deleted, or you no longer have access." />
        ) : (
          <CenteredSpinner label="Loading automation" />
        )}
      </View>
    );
  }

  const toggle = (enabled: boolean) => {
    update({ id: automation._id, enabled }).catch(() => toast.error("Couldn't update the automation"));
  };
  const start = () => {
    setStarting(true);
    void runNow({ automationId: automation._id })
      .catch((cause: Error) => toast.error(cause.message || "Couldn't start the run"))
      .then(() => setStarting(false));
  };

  return (
    <View className="flex-1">
      {header}
      <KeyboardAwareScrollView
        bottomOffset={16}
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: insets.bottom + 24, gap: 16 }}
      >
        <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
          {automationWhenText(automation)}
        </Text>
        <View className="rounded-xl border" style={{ borderColor: theme.border, backgroundColor: theme.card }}>
          <SwitchRow title="On" checked={automation.enabled} onCheckedChange={toggle} />
        </View>
        {canRunByHand(automation.trigger) ? (
          <Button
            fullWidth={false}
            loading={starting}
            disabled={starting || active !== false}
            leftIcon={<IconPlayerPlay size={16} color={theme.primaryForeground} />}
            onPress={start}
          >
            Run now
          </Button>
        ) : null}
        <SegmentedTabs value={tab} options={TABS} onChange={(next) => switchScreenTab(router, { pathname: "/automation/[automationId]/[tab]", params: { ...params, tab: next } }, "automationId")} />
        {tab === "settings" ? (
          <AutomationSettings automation={automation} repo={repo} onRemoved={leave} />
        ) : (
          <>
        <View className="gap-2">
          <Text accessibilityRole="header" className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
            Prompt
          </Text>
          <View className="rounded-xl border p-3" style={{ borderColor: theme.border, backgroundColor: theme.card }}>
            <Markdown>{automation.description}</Markdown>
          </View>
        </View>
        <View className="gap-2">
          <Text accessibilityRole="header" className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
            Runs
          </Text>
          {runs === undefined ? (
            <CenteredSpinner label="Loading runs" />
          ) : runs.length === 0 ? (
            <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
              No runs yet
            </Text>
          ) : (
            <View className="overflow-hidden rounded-xl border" style={{ borderColor: theme.border, backgroundColor: theme.card }}>
              {runs.map((run, index) => (
                <RunRow key={run._id} automation={automation} run={run} first={index === 0} />
              ))}
            </View>
          )}
          {showOlder && (
            <Button loading={loadingMore} disabled={loadingMore} onPress={showOlder}>
              Show older runs
            </Button>
          )}
        </View>
          </>
        )}
      </KeyboardAwareScrollView>
    </View>
  );
}

function RunLiveActivity({ runId }: { runId: AutomationRun["_id"] }) {
  const streaming = useStreamingActivity(`automation-run-${runId}`);
  return <LiveActivityStatus activityLog={streaming?.currentActivity} />;
}

function RunRow({ automation, run, first }: { automation: Doc<"automations">; run: AutomationRun; first: boolean }) {
  const theme = EVA_THEME[useScheme()];
  const acknowledge = useMutation(api.automations.acknowledgeRun);
  const cancel = useMutation(api.automations.cancelRun);
  const openPr = useOpenPr();
  const active = isAutomationRunActive(run.status);
  const [open, setOpen] = useState(first || active);
  const Chevron = open ? IconChevronDown : IconChevronRight;
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && !run.acknowledged && !active) acknowledge({ runId: run._id }).catch(() => undefined);
  };
  return (
    <View style={first ? undefined : { borderTopWidth: 1, borderColor: theme.border }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Run, ${run.status}`}
        onPress={toggle}
        className="min-h-12 flex-row items-center gap-2 px-3 py-2 active:opacity-70"
      >
        <Chevron size={14} color={theme.mutedForeground} />
        {run.status === "success" ? null : <Badge variant={automationRunTone(run.status)}>{run.status}</Badge>}
        {!run.acknowledged && !active ? <View className="size-1.5 rounded-full" style={{ backgroundColor: theme.primary }} /> : null}
        <TimeAgo at={run.startedAt} className="font-instrument-sans min-w-0 flex-1 text-xs" style={{ color: theme.mutedForeground }} />
        {run.finishedAt ? (
          <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
            {formatDuration(run.startedAt, run.finishedAt)}
          </Text>
        ) : null}
      </Pressable>
      {open ? (
        <View className="gap-3 px-3 pb-3">
          <RunVideo automation={automation} run={run} />
          {run.resultSummary ? <Markdown>{run.resultSummary}</Markdown> : null}
          {automation.actionsEnabled === true && run.findings && run.findings.length > 0 ? <FindingsList run={run} /> : null}
          {run.error ? (
            <Text className="font-instrument-sans text-sm" style={{ color: theme.destructive }}>
              {run.error}
            </Text>
          ) : null}
          {active ? <RunLiveActivity runId={run._id} /> : null}
          {!active && !run.resultSummary && !run.error ? (
            <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
              No report
            </Text>
          ) : null}
          {run.email ? <RunEmail runId={run._id} email={run.email} /> : null}
          <View className="flex-row flex-wrap gap-2">
            {run.prUrl ? (
              <Button
                size="sm"
                fullWidth={false}
                variant="secondary"
                leftIcon={<IconGitPullRequest size={14} color={theme.secondaryForeground} />}
                onPress={() => run.prUrl && openPr(run.prUrl, run.repoId)}
              >
                Open PR
              </Button>
            ) : null}
            {active ? (
              <Button
                size="sm"
                fullWidth={false}
                variant="outline"
                leftIcon={<IconPlayerStop size={14} color={theme.foreground} />}
                onPress={() => cancel({ runId: run._id }).catch(() => toast.error("Couldn't stop the run"))}
              >
                Stop
              </Button>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}
