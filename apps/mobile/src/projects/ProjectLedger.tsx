import type { Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  notStartedLabel,
  PROJECT_LEDGER_CLOCK_MS,
  type EstimateBar,
  type LedgerEvent,
} from "@eva/shared/projectLedger";
import { prShortLabel } from "@eva/shared/projectView";
import {
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconCircle,
  IconCircleDot,
  IconClock,
} from "@vvedantb/native-ui/icons";
import { Markdown } from "@vvedantb/native-ui/markdown";
import { withAlpha } from "@vvedantb/native-ui/theme";
import dayjs from "dayjs";
import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { projectStageAppearance, taskDisplayStatusAppearance } from "@/projects/phaseAppearance";
import { ProjectStageCounts } from "@/projects/ProjectProgress";
import { useProjectLedger, type ProjectTaskListRow } from "@/projects/useProjectStatus";
import { useNow } from "@eva/shared/clock";
import { displayTitle, timeAgo } from "@/ui/format";
import { useScheme } from "@/ui/theme";
import { chatHref } from "@/ui/screenTabs";

function ProjectEstimateBar({ bar }: { bar: EstimateBar }) {
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  if (bar.kind === "none") return null;
  const fill = bar.kind === "overdue" ? theme.warning : projectStageAppearance("done", scheme).bar;
  return (
    <View className="gap-1.5">
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-3">
        <Text className="font-instrument-sans-medium text-xs" style={{ fontWeight: "500", color: bar.kind === "overdue" ? theme.warning : theme.foreground }}>
          {bar.label}
        </Text>
        {bar.kind === "done" ? null : (
          <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
            Estimated finish: {bar.finish}
          </Text>
        )}
      </View>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`Time estimate, ${bar.label}`}
        className="h-1.5 overflow-hidden rounded-full"
        style={{ backgroundColor: theme.secondary }}
      >
        {bar.kind === "running" ? (
          <View className="absolute inset-y-0 right-0" style={{ left: `${bar.earliestRatio * 100}%`, backgroundColor: withAlpha(fill, 0.3) }} />
        ) : null}
        <View
          className="absolute inset-y-0 left-0"
          style={{ width: `${bar.kind === "running" ? bar.elapsedRatio * 100 : 100}%`, backgroundColor: fill }}
        />
      </View>
    </View>
  );
}

function LedgerRow({ time, mark, children }: { time?: ReactNode; mark?: ReactNode; children: ReactNode }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="flex-row gap-2">
      <View className="w-10 items-end pt-3">{time}</View>
      <View className="w-4 items-center">
        <View className="absolute inset-y-0" style={{ width: 1, backgroundColor: theme.border }} />
        {mark ? (
          <View className="mt-3 h-5 justify-center">
            <View className="py-0.5" style={{ backgroundColor: theme.background }}>
              {mark}
            </View>
          </View>
        ) : null}
      </View>
      <View className="min-w-0 flex-1 justify-center">{children}</View>
    </View>
  );
}

function LedgerFold({ title, children }: { title: string; children: ReactNode }) {
  const theme = EVA_THEME[useScheme()];
  const [open, setOpen] = useState(false);
  const Chevron = open ? IconChevronDown : IconChevronRight;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        className="min-h-11 flex-row items-center gap-1 py-3 active:opacity-70"
      >
        <Text className="font-instrument-sans shrink text-sm" style={{ color: theme.foreground }}>
          {title}
        </Text>
        <Chevron size={14} color={theme.mutedForeground} />
      </Pressable>
      {open ? <View className="pb-2">{children}</View> : null}
    </View>
  );
}

function LedgerTaskRow({ task }: { task: ProjectTaskListRow }) {
  const router = useRouter();
  const theme = EVA_THEME[useScheme()];
  const locked = task.locked === true;
  return (
    <Pressable
      accessibilityRole={locked ? "text" : "button"}
      disabled={locked}
      onPress={() => router.push(chatHref(task._id))}
      className="min-h-11 flex-row items-center gap-2 active:opacity-70"
    >
      <Text numberOfLines={1} className="font-instrument-sans min-w-0 flex-1 text-sm" style={{ color: locked ? theme.mutedForeground : theme.foreground }}>
        {task.numId !== undefined ? <Text style={{ color: theme.mutedForeground }}>#{task.numId} </Text> : null}
        {locked ? "Locked task" : displayTitle(task.title)}
      </Text>
      {task.prUrl ? (
        <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
          PR {prShortLabel(task.prUrl)}
        </Text>
      ) : null}
    </Pressable>
  );
}

function LedgerEventRow({ event }: { event: LedgerEvent<ProjectTaskListRow> }) {
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const mark =
    event.kind === "launched" ? (
      <IconCheck size={12} color={projectStageAppearance("done", scheme).text} />
    ) : event.kind === "estimate" ? (
      <IconClock size={12} color={theme.mutedForeground} />
    ) : (
      <IconCircle
        size={10}
        strokeWidth={3}
        color={event.logKind === "decision" || event.logKind === "question" ? theme.foreground : theme.mutedForeground}
      />
    );
  const detail =
    event.kind === "launched" ? (
      event.tasks.map((task) => <LedgerTaskRow key={task._id} task={task} />)
    ) : event.body ? (
      <Markdown>{event.body}</Markdown>
    ) : null;
  return (
    <LedgerRow
      time={
        <Text className="font-instrument-sans text-xs leading-5" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
          {dayjs(event.at).format("HH:mm")}
        </Text>
      }
      mark={mark}
    >
      {detail ? (
        <LedgerFold title={event.title}>{detail}</LedgerFold>
      ) : (
        <Text className="font-instrument-sans py-3 text-sm" style={{ color: theme.foreground }}>
          {event.title}
        </Text>
      )}
    </LedgerRow>
  );
}

function SectionLabel({ children }: { children: string }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Text accessibilityRole="header" className="font-instrument-sans-medium text-xs leading-5" style={{ fontWeight: "500", color: theme.mutedForeground }}>
      {children}
    </Text>
  );
}

export function ProjectLedger({ projectId, repoId }: { projectId: Id<"projects">; repoId: Id<"githubRepos"> }) {
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const [showAll, setShowAll] = useState(false);
  const clock = useNow(PROJECT_LEDGER_CLOCK_MS);
  const ledger = useProjectLedger(projectId, repoId, { showAll, now: clock });
  if (!ledger) return null;
  const { bar, history, now, tasks } = ledger;
  const hasTasks = tasks.active.length + tasks.notStarted.length > 0;
  if (!now && !hasTasks && history.days.length === 0 && history.hiddenCount === 0) return null;
  const nowColor = projectStageAppearance("done", scheme).text;

  return (
    <View className="mt-4 gap-4">
      <ProjectEstimateBar bar={bar} />
      <View>
        {history.hiddenCount > 0 ? (
          <LedgerRow>
            <Pressable accessibilityRole="button" onPress={() => setShowAll(!showAll)} className="min-h-11 justify-center active:opacity-70">
              <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                {showAll ? "Show less" : `Show all (${history.hiddenCount} more)`}
              </Text>
            </Pressable>
          </LedgerRow>
        ) : null}
        {history.days.map(({ day, events }) => (
          <View key={day}>
            <LedgerRow>
              <SectionLabel>{day}</SectionLabel>
            </LedgerRow>
            {events.map((event) => (
              <LedgerEventRow key={event.key} event={event} />
            ))}
          </View>
        ))}
        {now || hasTasks ? (
          <LedgerRow
            time={
              <Text className="font-instrument-sans-medium text-xs leading-5" style={{ fontWeight: "500", color: nowColor }}>
                Now
              </Text>
            }
            mark={<IconCircleDot size={14} color={nowColor} />}
          >
            <View className="gap-1.5 py-3">
              {now ? (
                <>
                  <Text className="font-instrument-sans-medium text-sm leading-5" style={{ fontWeight: "500", color: theme.foreground }}>
                    {now.headline}
                  </Text>
                  <Markdown>{now.now}</Markdown>
                  <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                    {timeAgo(now.updatedAt)}
                  </Text>
                </>
              ) : null}
              {hasTasks ? <ProjectStageCounts status={ledger.counts} /> : null}
            </View>
          </LedgerRow>
        ) : null}
        {tasks.active.map(({ row, view }) => {
          const { icon: StatusIcon, text } = taskDisplayStatusAppearance(view.displayStatus, scheme);
          return (
            <LedgerRow key={row._id} mark={<StatusIcon size={14} color={text} />}>
              <LedgerTaskRow task={row} />
            </LedgerRow>
          );
        })}
        {tasks.notStarted.length > 0 ? (
          <LedgerRow mark={<IconCircle size={14} color={theme.mutedForeground} />}>
            <LedgerFold title={notStartedLabel(tasks.notStarted.length)}>
              {tasks.notStarted.map(({ row }) => (
                <LedgerTaskRow key={row._id} task={row} />
              ))}
            </LedgerFold>
          </LedgerRow>
        ) : null}
        {now && now.upNext.length > 0 ? (
          <LedgerRow>
            <View className="gap-1 py-3">
              <SectionLabel>Up next</SectionLabel>
              {now.upNext.map((item) => (
                <Text key={item} className="font-instrument-sans text-sm" style={{ color: theme.foreground }}>
                  {`•  ${item}`}
                </Text>
              ))}
            </View>
          </LedgerRow>
        ) : null}
      </View>
    </View>
  );
}
