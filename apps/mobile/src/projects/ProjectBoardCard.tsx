import type { api } from "@eva/backend";
import { firstNameFromUser, projectSandboxDisplayStatus, showsSandboxStatusDot } from "@eva/shared";
import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { EVA_THEME } from "@eva/shared/evaTheme";
import type { ProjectStage } from "@eva/shared/projectStatus";
import { projectListLeadingMark, projectPeopleIds, projectSessionCountLabel } from "@eva/shared/projectView";
import type { AppProjectRow } from "@eva/shared/workRows";
import { IconFolderFilled } from "@tabler/icons-react-native";
import { SurfaceRow, UserAvatar } from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { Text, View } from "react-native";
import { projectStageAppearance } from "@/projects/phaseAppearance";
import { ProjectProgress } from "@/projects/ProjectProgress";
import { META_TEXT } from "@/quickTasks/QuickTaskRow";
import { AppTag, type App } from "@/ui/AppFilter";
import { displayTitle, timeAgo } from "@/ui/format";
import { AwaitingAnswerMark, WorkingMark } from "@/ui/RowStatus";
import { useScheme } from "@/ui/theme";

/** A project on the Board. The stage-coloured header tells it from a session. */
export function ProjectBoardCard({
  row: { project, status },
  users,
  stage,
  awaitingHint,
  app,
  onLongPress,
}: {
  row: AppProjectRow;
  users: FunctionReturnType<typeof api.users.listAll> | undefined;
  stage: ProjectStage;
  awaitingHint: string;
  app: App | undefined;
  onLongPress: () => void;
}) {
  const router = useRouter();
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const simpleSandboxControls = useSimpleViewPart("sandboxControls");
  const mark = projectListLeadingMark(project, status);
  const sandbox = projectSandboxDisplayStatus(project);
  const showSandbox = mark === undefined && showsSandboxStatusDot(sandbox, simpleSandboxControls);
  const muted = theme.mutedForeground;
  const sessionCountLabel = projectSessionCountLabel(status);
  const peopleIds = projectPeopleIds(project);
  const person = users?.find((user) => user._id === peopleIds[0]);
  const personName = person ? firstNameFromUser(person) : null;
  return (
    <SurfaceRow
      accessibilityLabel={["Project", displayTitle(project.title), mark === "awaiting_answer" ? awaitingHint : undefined, project.hasUnread ? "Unread" : undefined].filter(Boolean).join(", ")}
      backgroundColor={theme.card}
      className="min-h-[72px]"
      onPress={() => router.push({ pathname: "/project/[projectId]", params: { projectId: project._id, repo: project.repoId } })}
      onLongPress={onLongPress}
      longPressLabel="Project actions"
    >
      <View className="flex-row items-center gap-1.5 px-3 py-1.5" style={{ backgroundColor: projectStageAppearance(stage, scheme).bar }}>
        <IconFolderFilled size={13} color="#000" />
        <Text className="font-instrument-sans-medium flex-1" style={{ ...META_TEXT, fontWeight: "500", color: "#000" }}>
          Project
        </Text>
        {sessionCountLabel ? (
          <Text className="font-instrument-sans-medium" style={{ ...META_TEXT, color: "#000", fontVariant: ["tabular-nums"] }}>
            {sessionCountLabel}
          </Text>
        ) : null}
      </View>
      <View className="gap-1.5 px-3 py-3">
        {app ? <AppTag app={app} /> : null}
        <View className="flex-row items-start gap-2">
          <Text
            numberOfLines={2}
            className="font-instrument-sans-medium min-w-0 flex-1 text-sm"
            style={{ fontWeight: "500", color: theme.foreground }}
          >
            {displayTitle(project.title)}
          </Text>
          <View className="shrink-0 flex-row items-center gap-1.5 pt-0.5">
            {mark === "awaiting_answer" ? (
              <AwaitingAnswerMark />
            ) : mark === "running" ? (
              <WorkingMark />
            ) : showSandbox ? (
              <View
                className="size-2 rounded-full"
                style={{ backgroundColor: sandbox === "active" ? "#10b981" : withAlpha(muted, 0.4) }}
              />
            ) : null}
            {project.hasUnread ? <View className="size-1.5 rounded-full" style={{ backgroundColor: theme.primary }} /> : null}
          </View>
        </View>
        {project.description ? (
          <Text numberOfLines={2} className="font-instrument-sans" style={{ ...META_TEXT, color: muted }}>
            {project.description}
          </Text>
        ) : null}
        {status ? <ProjectProgress status={status} thin /> : null}
        <View className="flex-row items-center justify-between gap-2">
          <View className="min-w-0 flex-row items-center gap-1.5">
            {person ? <UserAvatar user={person} size={16} /> : null}
            {personName ? (
              <Text numberOfLines={1} className="font-instrument-sans min-w-0 shrink" style={{ ...META_TEXT, color: withAlpha(muted, 0.75) }}>
                {personName}
              </Text>
            ) : null}
            {peopleIds.length > 1 ? (
              <Text className="font-instrument-sans" style={{ ...META_TEXT, color: muted, fontVariant: ["tabular-nums"] }}>
                {`+${peopleIds.length - 1}`}
              </Text>
            ) : null}
          </View>
          <Text className="font-instrument-sans" style={{ ...META_TEXT, color: withAlpha(muted, 0.7), fontVariant: ["tabular-nums"] }}>
            {timeAgo(project._creationTime)}
          </Text>
        </View>
      </View>
    </SurfaceRow>
  );
}
