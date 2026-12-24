import { api } from "@eva/backend";
import { firstNameByUserId, groupByReviewer, needsYouHint, projectSandboxDisplayStatus, showsSandboxStatusDot } from "@eva/shared";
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
import { useLargerText, withAlpha } from "@vvedantb/native-ui/theme";
import { useQuery } from "convex/react";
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
import { ReviewerHeader, reviewerItem, type ReviewerItem } from "@/ui/ReviewerHeader";
import { AwaitingAnswerMark, WorkingMark } from "@/ui/RowStatus";
import { useScheme } from "@/ui/theme";

type BoardItem = ReviewerItem | { kind: "project"; key: string; project: ProjectListRow };

const projectItem = (project: ProjectListRow): BoardItem => ({ kind: "project", key: project._id, project });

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
  const viewerId = useQuery(api.auth.me, {});
  const users = useQuery(api.users.listAll, {});
  const names = new Map<string, string>(firstNameByUserId(users ?? []));
  const nameOf = (userId: string) => names.get(userId);
  const appById = new Map<string, App>(apps.map((app) => [app._id, app]));
  return (
    <BoardScroller>
      {PROJECT_STAGES.filter((stage) => !hiddenStages.includes(stage)).map((stage) => {
        const items = projects.filter((project) => projectListStage(project, statuses.get(project._id)) === stage);
        const label = PROJECT_STAGE_LABELS[stage];
        const rows: BoardItem[] =
          stage === "in_review"
            ? groupByReviewer(
                items.map((project) => ({ project, review: statuses.get(project._id)?.review })),
                viewerId,
              ).flatMap((group) => [
                reviewerItem(group, viewerId, nameOf),
                ...group.rows.map((row) => projectItem(row.project)),
              ])
            : items.map(projectItem);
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
              data={rows}
              keyExtractor={(item) => item.key}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={<FoldFooter open count={0} empty="No projects" />}
              ItemSeparatorComponent={CardGap}
              renderItem={({ item }) => {
                if (item.kind === "reviewer") return <ReviewerHeader item={item} />;
                const { project } = item;
                const status = statuses.get(project._id);
                return (
                  <ProjectBoardCard
                    project={project}
                    stage={stage}
                    mark={projectListLeadingMark(project, status)}
                    awaitingHint={needsYouHint(status?.review, viewerId, nameOf)}
                    app={apps.length > 1 ? appById.get(project.repoId) : undefined}
                    onLongPress={() => onLongPress(project)}
                  />
                );
              }}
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
  awaitingHint,
  app,
  onLongPress,
}: {
  project: ProjectListRow;
  stage: ProjectStage;
  mark: ReturnType<typeof projectListLeadingMark>;
  awaitingHint: string;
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
      accessibilityLabel={[displayTitle(project.title), mark === "awaiting_answer" ? awaitingHint : undefined, project.hasUnread ? "Unread" : undefined].filter(Boolean).join(", ")}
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
