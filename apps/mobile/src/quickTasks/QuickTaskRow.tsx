import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { taskScheduledAt, type api } from "@eva/backend";
import { BOARD_COLUMN_LABELS, firstNameFromUser, formatEntityNumLabel, prStateLabel, type BoardColumn } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  IconClock,
  IconFileText,
  IconGitPullRequest,
  IconTag,
  type IconProps,
} from "@vvedantb/native-ui/icons";
import { Checkbox, SurfaceRow, UserAvatar } from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import type { FunctionReturnType } from "convex/server";
import dayjs from "dayjs";
import { useRouter } from "expo-router";
import type { ComponentType } from "react";
import { Text, View } from "react-native";
import { quickTaskDraftRoute, type QuickTaskDraft } from "@/quickTasks/DraftsMenu";
import { PriorityIcon } from "@/quickTasks/PriorityIcon";
import { statusAppearance } from "@/quickTasks/statusAppearance";
import { displayTitle, timeAgo } from "@/ui/format";
import { AwaitingAnswerMark, WorkingMark } from "@/ui/RowStatus";
import { useScheme, XS_TRACKING } from "@/ui/theme";
import { AppCardLogo, type App } from "@/ui/AppFilter";
import { chatHref } from "@/ui/screenTabs";

type QuickTask = FunctionReturnType<typeof api.sessions.listBoardPage>["page"][number];
type QuickTaskRowTask = Pick<
  QuickTask,
  "_id" | "_creationTime" | "repoId" | "title" | "isExecuting" | "hasUnread" | "isAwaitingAnswer" | "numId" | "priority" | "tags" | "createdAt" | "run" | "prState"
> & { sandboxStatus?: QuickTask["sandboxStatus"] };
type User = FunctionReturnType<typeof api.users.listAll>[number];

const MAX_TAGS = 3;

export const META_TEXT = { fontSize: 12, lineHeight: 16, letterSpacing: XS_TRACKING };

const SANDBOX_DOT = {
  active: { color: "#10b981", label: "Awake" },
  starting: { color: "#fbbf24", label: "Waking up" },
  stopping: { color: "#fbbf24", label: "Going to sleep" },
  closed: { color: undefined, label: "Asleep" },
};

export function MetaPill({ icon: Icon, label }: { icon?: ComponentType<IconProps>; label: string }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View
      className="max-w-48 flex-row items-center gap-1 self-start rounded-full border px-2 py-0.5"
      style={{ backgroundColor: theme.secondary, borderColor: theme.border }}
    >
      {Icon ? <Icon size={12} color={theme.secondaryForeground} /> : null}
      <Text
        numberOfLines={1}
        className="font-instrument-sans-medium shrink"
        style={{ ...META_TEXT, fontWeight: "500", color: theme.secondaryForeground }}
      >
        {label}
      </Text>
    </View>
  );
}

export function QuickTaskDraftRow({ draft, app }: { draft: QuickTaskDraft; app?: App }) {
  const router = useRouter();
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const muted = theme.mutedForeground;
  return (
    <SurfaceRow
      accessibilityLabel={displayTitle(draft.title)}
      accessibilityHint="Draft"
      accentColor={statusAppearance("todo", scheme).bar}
      backgroundColor={theme.card}
      className="min-h-[72px] gap-1.5 px-3 py-3 pl-3.5"
      onPress={() => router.push(quickTaskDraftRoute(draft))}
    >
      <View className="flex-row items-center gap-1.5">
        {app ? <AppCardLogo app={app} /> : null}
        <Text numberOfLines={1} className="font-instrument-sans-medium min-w-0 flex-1 text-sm" style={{ fontWeight: "500", color: theme.foreground }}>
          {displayTitle(draft.title)}
        </Text>
      </View>
      <View className="mt-0.5 flex-row items-center justify-between gap-2 pt-0.5">
      <MetaPill icon={IconFileText} label="Draft" />
      <Text className="font-instrument-sans" style={{ ...META_TEXT, color: withAlpha(muted, 0.7), fontVariant: ["tabular-nums"] }}>
        {timeAgo(draft.updatedAt ?? draft._creationTime)}
      </Text>
    </View>
    </SurfaceRow>
  );
}

export function QuickTaskRow({
  task,
  status,
  awaitingHint = "Eva asked you a question",
  hasError,
  creator,
  app,
  onLongPress,
  selection,
}: {
  task: QuickTaskRowTask;
  status: BoardColumn;
  awaitingHint?: string;
  hasError: boolean;
  creator: User | undefined;
  app?: App;
  onLongPress?: () => void;
  selection?: { checked: boolean; onToggle: () => void };
}) {
  const router = useRouter();
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const simpleSandboxControls = useSimpleViewPart("sandboxControls");
  const showError = hasError && status !== "done";
  const appearance = statusAppearance(status, scheme);
  const isInProgress = !hasError && status === "in_progress";
  const showWorking = !hasError && !isInProgress && task.isExecuting;
  const sandbox = task.sandboxStatus ? SANDBOX_DOT[task.sandboxStatus] : undefined;
  const showSandbox = sandbox !== undefined && !simpleSandboxControls;
  const showUnread = task.hasUnread && !task.isExecuting;
  const numLabel = formatEntityNumLabel({ numId: task.numId });
  const creatorFirstName = creator ? firstNameFromUser(creator) : null;
  const scheduledAt = taskScheduledAt(task);
  const scheduled = scheduledAt
    ? `${status === "todo" ? "Scheduled for" : "Was scheduled for"} ${dayjs(scheduledAt).format("MMM D, h:mm A")}`
    : undefined;
  const hint = [
    BOARD_COLUMN_LABELS[status],
    showError ? "Latest run failed" : undefined,
    task.isAwaitingAnswer ? awaitingHint : showWorking ? "Eva is replying" : showSandbox ? sandbox.label : undefined,
    showUnread ? "Unread" : undefined,
    scheduled,
  ]
    .filter(Boolean)
    .join(", ");
  const settledPr = task.prState === "merged" || task.prState === "closed" ? task.prState : undefined;
  const muted = theme.mutedForeground;
  const age = (
    <Text className="font-instrument-sans" style={{ ...META_TEXT, color: withAlpha(muted, 0.7), fontVariant: ["tabular-nums"] }}>
      {timeAgo(task.createdAt ?? task._creationTime)}
    </Text>
  );

  return (
    <SurfaceRow
      accessibilityLabel={displayTitle(task.title)}
      accessibilityHint={selection ? (selection.checked ? "Selected" : "Not selected") : hint}
      accentColor={showError ? theme.destructive : appearance.bar}
      backgroundColor={showError ? withAlpha(theme.destructive, 0.05) : theme.card}
      borderColor={showError ? withAlpha(theme.destructive, 0.3) : undefined}
      className="min-h-[72px] gap-1.5 px-3 py-3 pl-3.5"
      onPress={
        selection
          ? selection.onToggle
          : () => router.push(chatHref(task._id))
      }
      onLongPress={selection ? selection.onToggle : onLongPress}
      longPressLabel="Task actions"
    >
      <View className="flex-row items-start gap-2">
        {selection ? <Checkbox checked={selection.checked} onCheckedChange={selection.onToggle} accessibilityLabel="Select task" /> : null}
        <View className="min-w-0 flex-1 flex-row items-baseline gap-1.5">
          {app ? (
            <View className="self-center">
              <AppCardLogo app={app} />
            </View>
          ) : null}
          {numLabel ? (
            <Text style={{ ...META_TEXT, fontFamily: "monospace", color: withAlpha(muted, 0.55), fontVariant: ["tabular-nums"] }}>
              {numLabel}
            </Text>
          ) : null}
          <Text
            numberOfLines={1}
            className="font-instrument-sans-medium min-w-0 flex-1 text-sm"
            style={{ fontWeight: "500", color: theme.foreground }}
          >
            {displayTitle(task.title)}
          </Text>
        </View>
        <View className="shrink-0 flex-row items-center gap-1.5 pt-0.5">
          {task.priority ? <PriorityIcon level={task.priority} /> : null}
          {task.isAwaitingAnswer ? (
            <AwaitingAnswerMark />
          ) : showWorking ? (
            <WorkingMark />
          ) : showSandbox ? (
            <View
              className="size-2 rounded-full"
              style={{ backgroundColor: sandbox.color ?? withAlpha(muted, 0.4) }}
            />
          ) : null}
          {showUnread ? <View className="size-1.5 rounded-full" style={{ backgroundColor: theme.primary }} /> : null}
          {scheduled ? <IconClock size={14} color={theme.primary} /> : null}
        </View>
      </View>

      {settledPr || (task.tags && task.tags.length > 0) ? (
        <View className="flex-row flex-wrap items-center gap-1">
          {settledPr ? <MetaPill icon={IconGitPullRequest} label={prStateLabel(settledPr)} /> : null}
          {(task.tags ?? []).slice(0, MAX_TAGS).map((tag) => (
            <View
              key={tag}
              className="max-w-36 flex-row items-center gap-1 rounded-full border px-2 py-0.5"
              style={{ backgroundColor: theme.secondary, borderColor: theme.border }}
            >
              <View className="shrink-0">
                <IconTag size={12} color={theme.secondaryForeground} />
              </View>
              <Text numberOfLines={1} className="font-instrument-sans-medium shrink" style={{ ...META_TEXT, fontWeight: "500", color: theme.secondaryForeground }}>
                {tag}
              </Text>
            </View>
          ))}
          {task.tags && task.tags.length > MAX_TAGS ? (
            <Text
              accessibilityLabel={`${task.tags.length - MAX_TAGS} more tags`}
              className="font-instrument-sans-medium"
              style={{ ...META_TEXT, fontWeight: "500", color: muted, fontVariant: ["tabular-nums"] }}
            >
              {`+${task.tags.length - MAX_TAGS}`}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View className="mt-0.5 flex-row items-center justify-between gap-2 pt-0.5">
        <View className="min-w-0 flex-row items-center gap-1.5">
          {creator ? (
            <>
              <UserAvatar user={creator} size={16} />
              {creatorFirstName ? (
                <Text numberOfLines={1} className="font-instrument-sans min-w-0" style={{ ...META_TEXT, color: withAlpha(muted, 0.75) }}>
                  {creatorFirstName}
                </Text>
              ) : null}
            </>
          ) : null}
        </View>
        {age}
      </View>
    </SurfaceRow>
  );
}
