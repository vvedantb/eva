import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import type { api } from "@eva/backend";
import { NEEDS_YOU_LABEL, projectSandboxDisplayStatus, repoDisplayLabel, showsSandboxStatusDot, splitNeedsYou } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import type { ProjectStage } from "@eva/shared/projectStatus";
import {
  PROJECT_STAGE_LABELS,
  PROJECT_STAGES,
  projectActivityAt,
  projectListLeadingMark,
  projectListStage,
  type ProjectListGrouping,
} from "@eva/shared/projectView";
import { tabBarReserve } from "@vvedantb/native-ui/floating";
import { ListDivider } from "@vvedantb/native-ui/primitives";
import { useLargerText } from "@vvedantb/native-ui/theme";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, SectionList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { projectStageAppearance } from "@/projects/phaseAppearance";
import { persistedIdSet } from "@/storage/persistedStore";
import { AppGroupHeader } from "@/ui/AppGroupHeader";
import type { App } from "@/ui/AppFilter";
import { FoldFooter, FoldHeader } from "@/ui/FoldHeader";
import { displayTitle } from "@/ui/format";
import { LIST_ROW_CLASS } from "@/ui/listRow";
import { LIST_WINDOW } from "@/ui/listWindow";
import { RepoLogo } from "@/ui/RepoLogo";
import { RowStatus } from "@/ui/RowStatus";
import { RowTime } from "@/ui/RowTime";
import { useScheme } from "@/ui/theme";

/** A `projects.list` row. */
export type ProjectListRow = FunctionReturnType<typeof api.projects.list>[number];
/** A `projects.listStatusesForRepo` row. */
export type ProjectStatusRow = FunctionReturnType<typeof api.projects.listStatusesForRepo>[number];
type Row = { project: ProjectListRow; repo: App };
type Section =
  | { key: string; kind: "app"; repo: App; label: string; open: boolean; data: Row[] }
  | { key: ProjectStage; kind: "stage"; stage: ProjectStage; count: number; open: boolean; data: Row[] }
  | { key: "needs_you" | "rest"; kind: "needs_you" | "rest"; data: Row[] };

const closedProjectGroups = persistedIdSet("projectGroupsClosed");

/**
 * The web Projects sidebar list at phone width (`grouping`): one list with
 * Needs you on top while it has rows, or folding groups of flat rows, one per
 * app or one per stage. A row starts with its sandbox dot (its app logo when
 * rows mix apps), as a session row does. A tap opens
 * the project; a long press calls `onLongPress`.
 */
export function ProjectsAppList({
  apps,
  projects,
  statuses,
  grouping,
  hiddenStages,
  onLongPress,
}: {
  apps: App[];
  projects: ProjectListRow[];
  statuses: ReadonlyMap<string, ProjectStatusRow>;
  grouping: ProjectListGrouping;
  hiddenStages: readonly ProjectStage[];
  onLongPress: (project: ProjectListRow) => void;
}) {
  const largerText = useLargerText();
  const insets = useSafeAreaInsets();
  const simpleSandboxControls = useSimpleViewPart("sandboxControls");
  const [closed, toggleClosed] = closedProjectGroups.useSet("all");
  const appById = new Map<string, App>(apps.map((app) => [app._id, app]));
  const rowsOf = (list: ProjectListRow[]): Row[] =>
    list.flatMap((project) => {
      const repo = appById.get(project.repoId);
      return repo ? [{ project, repo }] : [];
    });
  const stageOf = (row: Row): ProjectStage => projectListStage(row.project, statuses.get(row.project._id));
  const rows = rowsOf(projects);

  const flat = grouping === "none" ? splitNeedsYou(rows, (row) => row.project.isAwaitingAnswer) : undefined;
  const groups: Section[] = flat
    ? [
        ...(flat.needsYou.length > 0 ? [{ key: "needs_you" as const, kind: "needs_you" as const, data: flat.needsYou }] : []),
        { key: "rest", kind: "rest", data: flat.rest },
      ]
    : grouping === "app"
      ? apps.flatMap((repo): Section[] => {
          const data = rows.filter((row) => row.repo._id === repo._id);
          if (data.length === 0) return [];
          const open = !closed.has(repo._id);
          return [{ key: repo._id, kind: "app", repo, label: repoDisplayLabel(repo), open, data: open ? data : [] }];
        })
      : PROJECT_STAGES.filter((stage) => !hiddenStages.includes(stage)).map((stage): Section => {
          const data = rows.filter((row) => stageOf(row) === stage);
          const open = !closed.has(stage);
          return { key: stage, kind: "stage", stage, count: data.length, open, data: open ? data : [] };
        });
  const sections: Section[] = groups;

  return (
    <SectionList
      {...LIST_WINDOW}
      sections={sections}
      keyExtractor={(row) => row.project._id}
      keyboardShouldPersistTaps="handled"
      stickySectionHeadersEnabled={false}
      renderSectionHeader={({ section }) =>
        section.kind === "rest" ? null : (
          <ProjectSectionHeader section={section} onToggle={() => toggleClosed(section.key)} />
        )
      }
      ItemSeparatorComponent={ListDivider}
      renderItem={({ item, section }) => {
        const mark = projectListLeadingMark(item.project, statuses.get(item.project._id));
        const sandbox = projectSandboxDisplayStatus(item.project);
        return (
          <ProjectListItem
            row={item}
            leading={
              section.kind !== "app" && mark === undefined ? (
                <RepoLogo logoUrl={item.repo.logoUrl} size={14} />
              ) : mark === undefined && !showsSandboxStatusDot(sandbox, simpleSandboxControls) ? null : (
                <RowStatus awaitingAnswer={mark === "awaiting_answer"} working={mark === "running"} tone={sandbox === "active" ? "active" : "cancelled"} />
              )
            }
            onLongPress={() => onLongPress(item.project)}
          />
        );
      }}
      renderSectionFooter={({ section }) =>
        section.kind === "stage" ? (
          <FoldFooter open={section.open} count={section.count} empty="No projects" />
        ) : null
      }
      contentContainerStyle={{ paddingBottom: tabBarReserve(largerText, insets.bottom) }}
    />
  );
}

function ProjectSectionHeader({
  section,
  onToggle,
}: {
  section: Section;
  onToggle: () => void;
}) {
  const scheme = useScheme();
  switch (section.kind) {
    case "needs_you":
      return (
        <Text
          accessibilityRole="header"
          className="font-instrument-sans px-4 pb-1 pt-3 text-xs"
          style={{ color: EVA_THEME[scheme].mutedForeground }}
        >
          {NEEDS_YOU_LABEL}
        </Text>
      );
    case "rest":
      return null;
    case "app":
      return <AppGroupHeader repo={section.repo} label={section.label} open={section.open} onToggle={onToggle} />;
    case "stage": {
      const { icon, text } = projectStageAppearance(section.stage, scheme);
      return (
        <View className="px-3">
          <FoldHeader
            icon={icon}
            color={text}
            label={PROJECT_STAGE_LABELS[section.stage]}
            count={section.count}
            noun="project"
            open={section.open}
            onToggle={onToggle}
          />
        </View>
      );
    }
  }
}

function ProjectListItem({
  row: { project },
  leading,
  onLongPress,
}: {
  row: Row;
  leading: ReactNode;
  onLongPress: () => void;
}) {
  const router = useRouter();
  const theme = EVA_THEME[useScheme()];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[displayTitle(project.title), project.hasUnread ? "Unread" : undefined].filter(Boolean).join(", ")}
      onPress={() => router.push({ pathname: "/project/[projectId]", params: { projectId: project._id, repo: project.repoId } })}
      onLongPress={onLongPress}
      className={LIST_ROW_CLASS}
    >
      <View className="w-[18px] items-center">{leading}</View>
      <Text numberOfLines={1} className="font-instrument-sans min-w-0 flex-1 text-sm" style={{ color: theme.foreground }}>
        {displayTitle(project.title)}
      </Text>
      {project.hasUnread ? <View className="size-1.5 rounded-full" style={{ backgroundColor: theme.primary }} /> : null}
      <RowTime at={projectActivityAt(project)} />
    </Pressable>
  );
}
