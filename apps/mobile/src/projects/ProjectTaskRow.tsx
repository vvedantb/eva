import { prStateLabel } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  projectPullRequestLine,
  projectPullRequestTitle,
  type ProjectPullRequest,
  type ProjectTaskRowLine,
  type ProjectTaskView,
} from "@eva/shared/projectView";
import { IconLock } from "@tabler/icons-react-native";
import { SurfaceRow } from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { toast } from "@vvedantb/native-ui/toast";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { openExternalUrl } from "@/openExternalUrl";
import { taskDisplayStatusAppearance } from "@/projects/phaseAppearance";
import type { ProjectTaskListRow } from "@/projects/useProjectStatus";
import { META_TEXT } from "@/quickTasks/QuickTaskRow";
import { PrIcon } from "@/sessions/SessionListRow";
import { displayTitle, timeAgo } from "@/ui/format";
import { useScheme } from "@/ui/theme";
import { chatHref } from "@/ui/screenTabs";

function FlatRow({
  icon,
  title,
  meta,
  detail,
  trailing,
  accessibilityLabel,
  accessibilityHint,
  onPress,
  onLongPress,
}: {
  icon: ReactNode;
  title: string;
  meta?: string;
  detail?: string;
  trailing?: ReactNode;
  accessibilityLabel: string;
  accessibilityHint?: string;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const theme = EVA_THEME[useScheme()];
  return (
    <SurfaceRow
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      backgroundColor="transparent"
      className="min-h-11 flex-row items-start gap-2.5 px-2 py-2"
      onPress={onPress}
      onLongPress={onLongPress}
      longPressLabel="Task actions"
    >
      <View className="h-5 justify-center">{icon}</View>
      <View className="min-w-0 flex-1">
        <View className="min-w-0 flex-row items-center gap-2.5">
          <Text numberOfLines={1} className="min-w-0 shrink font-instrument-sans-medium text-sm" style={{ fontWeight: "500", color: theme.foreground }}>
            {title}
          </Text>
          {meta ? (
            <Text className="shrink-0 font-instrument-sans" style={{ ...META_TEXT, color: theme.mutedForeground }}>
              {meta}
            </Text>
          ) : null}
        </View>
        {detail ? (
          <Text numberOfLines={1} className="font-instrument-sans" style={{ ...META_TEXT, color: theme.mutedForeground }}>
            {detail}
          </Text>
        ) : null}
      </View>
      {trailing}
    </SurfaceRow>
  );
}

export function ProjectTaskRow({
  task,
  view,
  line,
  onLongPress,
}: {
  task: ProjectTaskListRow;
  view: ProjectTaskView;
  line: ProjectTaskRowLine;
  onLongPress?: () => void;
}) {
  const router = useRouter();
  const scheme = useScheme();
  const muted = EVA_THEME[scheme].mutedForeground;
  const { icon: StatusIcon, text } = taskDisplayStatusAppearance(view.displayStatus, scheme);
  const icon = <StatusIcon size={14} color={text} />;
  if (task.locked === true) {
    return (
      <FlatRow
        icon={icon}
        title="Locked task"
        meta={line.number}
        detail={line.actionReason}
        trailing={<IconLock size={14} color={muted} />}
        accessibilityLabel="Locked task"
        accessibilityHint="You do not have access to this repo"
        onPress={() => toast("You do not have access to this repo")}
      />
    );
  }
  return (
    <FlatRow
      icon={icon}
      title={displayTitle(task.title)}
      meta={line.number}
      detail={line.actionReason}
      trailing={
        <Text className="font-instrument-sans" style={{ ...META_TEXT, color: withAlpha(muted, 0.7), fontVariant: ["tabular-nums"] }}>
          {timeAgo(task.updatedAt ?? task._creationTime)}
        </Text>
      }
      accessibilityLabel={`${displayTitle(task.title)}, ${line.full}`}
      onPress={() => router.push(chatHref(task._id))}
      onLongPress={onLongPress}
    />
  );
}

export function ProjectTaskPrRow({ pr }: { pr: ProjectPullRequest }) {
  const scheme = useScheme();
  const title = displayTitle(projectPullRequestTitle(pr));
  return (
    <FlatRow
      icon={<PrIcon state={pr.state} scheme={scheme} />}
      title={title}
      meta={projectPullRequestLine(pr)}
      accessibilityHint={projectPullRequestLine(pr)}
      accessibilityLabel={`Open the PR ${title}, ${prStateLabel(pr.state).toLowerCase()}`}
      onPress={() => void openExternalUrl(pr.prUrl)}
    />
  );
}
