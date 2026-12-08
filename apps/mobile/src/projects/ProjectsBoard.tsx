import { projectSandboxDisplayStatus, showsSandboxStatusDot } from "@eva/shared";
import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { EVA_THEME } from "@eva/shared/evaTheme";
import type { ProjectStage } from "@eva/shared/projectStatus";
import {
  PROJECT_STAGE_LABELS,
  PROJECT_STAGES,
  projectListLeadingMark,
  projectListStage,
} from "@eva/shared/projectView";
import { tabBarReserve } from "@vvedantb/native-ui/floating";
import { SurfaceRow } from "@vvedantb/native-ui/primitives";
import { useLargerText } from "@vvedantb/native-ui/theme";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { useRouter } from "expo-router";
import { FlatList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { projectStageAppearance } from "@/projects/phaseAppearance";
import type { ProjectListRow, ProjectStatusRow } from "@/projects/ProjectsAppList";
import { META_TEXT } from "@/quickTasks/QuickTaskRow";
import { AppTag, type App } from "@/ui/AppFilter";
import { BoardColumn, BoardScroller } from "@/ui/BoardColumns";
import { CardGap, FoldFooter } from "@/ui/FoldHeader";
import { displayTitle, timeAgo } from "@/ui/format";
import { LIST_WINDOW } from "@/ui/listWindow";
import { AwaitingAnswerMark, WorkingMark } from "@/ui/RowStatus";
import { useScheme } from "@/ui/theme";

/**
 * The web `ProjectsKanbanView` at phone width: a column per shown stage
 * (`BoardScroller`), each a stack of project cards. A card has the stage
 * stripe, the app (when more than one app shows), the title with its
 * status mark and unread dot, a two-line description and the age. A tap opens the
 * project; a long press calls `onLongPress`. No Timeline view yet.
 */
export function ProjectsBoard({
  apps,
  projects,
  statuses,
  hiddenStages,
  onLongPress,
}: {
  apps: App[];
  projects: ProjectListRow[];
  statuses: ReadonlyMap<string, ProjectStatusRow>;
  hiddenStages: readonly ProjectStage[];
  onLongPress: (project: ProjectListRow) => void;
}) {
  const largerText = useLargerText();
  const insets = useSafeAreaInsets();
  const scheme = useScheme();
  const appById = new Map<string, App>(apps.map((app) => [app._id, app]));
  return (
    <BoardScroller>
      {PROJECT_STAGES.filter((stage) => !hiddenStages.includes(stage)).map((stage) => {
        const items = projects.filter((project) => projectListStage(project, statuses.get(project._id)) === stage);
        const label = PROJECT_STAGE_LABELS[stage];
        return (
          <BoardColumn
            key={stage}
            label={label}
            appearance={projectStageAppearance(stage, scheme)}
            count={String(items.length)}
            accessibilityLabel={`${label}, ${items.length} ${items.length === 1 ? "project" : "projects"}`}
          >
            <FlatList
              {...LIST_WINDOW}
              nestedScrollEnabled
              data={items}
              keyExtractor={(project) => project._id}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={<FoldFooter open count={0} empty="No projects" />}
              ItemSeparatorComponent={CardGap}
              renderItem={({ item }) => (
                <ProjectBoardCard
                  project={item}
                  stage={stage}
                  mark={projectListLeadingMark(item, statuses.get(item._id))}
                  app={apps.length > 1 ? appById.get(item.repoId) : undefined}
                  onLongPress={() => onLongPress(item)}
                />
              )}
              contentContainerStyle={{ paddingHorizontal: 4, paddingBottom: tabBarReserve(largerText, insets.bottom) }}
            />
          </BoardColumn>
        );
      })}
    </BoardScroller>
  );
}

function ProjectBoardCard({
  project,
  stage,
  mark,
  app,
  onLongPress,
}: {
  project: ProjectListRow;
  stage: ProjectStage;
  mark: ReturnType<typeof projectListLeadingMark>;
  app: App | undefined;
  onLongPress: () => void;
}) {
  const router = useRouter();
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const simpleSandboxControls = useSimpleViewPart("sandboxControls");
  const sandbox = projectSandboxDisplayStatus(project);
  const showSandbox = mark === undefined && showsSandboxStatusDot(sandbox, simpleSandboxControls);
  const muted = theme.mutedForeground;
  return (
    <SurfaceRow
      accessibilityLabel={[displayTitle(project.title), project.hasUnread ? "Unread" : undefined].filter(Boolean).join(", ")}
      accentColor={projectStageAppearance(stage, scheme).bar}
      backgroundColor={theme.card}
      className="min-h-[72px] gap-1.5 px-3 py-3 pl-3.5"
      onPress={() => router.push({ pathname: "/project/[projectId]", params: { projectId: project._id, repo: project.repoId } })}
      onLongPress={onLongPress}
      longPressLabel="Project actions"
    >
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
      <Text className="font-instrument-sans" style={{ ...META_TEXT, color: withAlpha(muted, 0.7), fontVariant: ["tabular-nums"] }}>
        {timeAgo(project._creationTime)}
      </Text>
    </SurfaceRow>
  );
}
