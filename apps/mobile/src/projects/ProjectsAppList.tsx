import type { api } from "@eva/backend";
import { repoDisplayLabel } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import type { ProjectStage } from "@eva/shared/projectStatus";
import {
  PROJECT_STAGE_LABELS,
  PROJECT_STAGES,
  projectListLeadingMark,
  projectListPill,
  type ProjectListGrouping,
} from "@eva/shared/projectView";
import { tabBarReserve } from "@vvedantb/native-ui/floating";
import { ListDivider } from "@vvedantb/native-ui/primitives";
import { useLargerText, withAlpha } from "@vvedantb/native-ui/theme";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, SectionList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { projectStageAppearance } from "@/projects/phaseAppearance";
import { persistedIdSet } from "@/storage/persistedStore";
import { AppGroupHeader } from "@/ui/AppGroupHeader";
import type { App } from "@/ui/AppFilter";
import { FoldBandHeader, FoldFooter, FoldHeader } from "@/ui/FoldHeader";
import { displayTitle } from "@/ui/format";
import { LIST_WINDOW } from "@/ui/listWindow";
import { RepoLogo } from "@/ui/RepoLogo";
import { AwaitingAnswerMark, WorkingMark } from "@/ui/RowStatus";
import { useScheme } from "@/ui/theme";

/** A `projects.list` row. */
export type ProjectListRow = FunctionReturnType<typeof api.projects.list>[number];
/** A `projects.listStatusesForRepo` row. */
export type ProjectStatusRow = FunctionReturnType<typeof api.projects.listStatusesForRepo>[number];
type Row = { project: ProjectListRow; repo: App };
type Section =
  | { key: string; kind: "app"; repo: App; label: string; open: boolean; data: Row[] }
  | { key: ProjectStage; kind: "stage"; stage: ProjectStage; count: number; open: boolean; data: Row[] }
  | { key: "finished"; kind: "finished"; open: boolean; data: Row[] };

const closedProjectGroups = persistedIdSet("projectGroupsClosed");

/**
 * The web Projects sidebar list at phone width: the projects as folding
 * groups of flat rows, one per app or one per stage (`grouping`), then
 * Finished (archived projects across the apps, newest first, folded until
 * opened; its count shows while folded). Grouped by stage, a row starts with
 * its app logo and its pill shows only "N need you". A tap opens the
 * project; a long press calls `onLongPress`.
 */
export function ProjectsAppList({
  apps,
  projects,
  archived,
  statuses,
  grouping,
  hiddenStages,
  onLongPress,
}: {
  apps: App[];
  projects: ProjectListRow[];
  archived: ProjectListRow[] | undefined;
  statuses: ReadonlyMap<string, ProjectStatusRow>;
  grouping: ProjectListGrouping;
  hiddenStages: readonly ProjectStage[];
  onLongPress: (project: ProjectListRow) => void;
}) {
  const largerText = useLargerText();
  const insets = useSafeAreaInsets();
  const [closed, toggleClosed] = closedProjectGroups.useSet("all");
  const [finishedOpen, setFinishedOpen] = useState(false);
  const appById = new Map<string, App>(apps.map((app) => [app._id, app]));
  const rowsOf = (list: ProjectListRow[]): Row[] =>
    list.flatMap((project) => {
      const repo = appById.get(project.repoId);
      return repo ? [{ project, repo }] : [];
    });
  const stageOf = (row: Row): ProjectStage => statuses.get(row.project._id)?.stage ?? "todo";
  const rows = rowsOf(projects);

  const groups: Section[] =
    grouping === "app"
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
  const finishedRows = rowsOf(archived ?? []).sort((a, b) => (b.project.archivedAt ?? 0) - (a.project.archivedAt ?? 0));
  const sections: Section[] = [
    ...groups,
    { key: "finished", kind: "finished", open: finishedOpen, data: finishedOpen ? finishedRows : [] },
  ];

  return (
    <SectionList
      {...LIST_WINDOW}
      sections={sections}
      keyExtractor={(row) => row.project._id}
      keyboardShouldPersistTaps="handled"
      stickySectionHeadersEnabled={false}
      renderSectionHeader={({ section }) => (
        <ProjectSectionHeader
          section={section}
          finishedCount={finishedRows.length}
          onToggle={() => (section.kind === "finished" ? setFinishedOpen(!finishedOpen) : toggleClosed(section.key))}
        />
      )}
      ItemSeparatorComponent={ListDivider}
      renderItem={({ item, section }) => {
        const status = section.kind === "finished" ? undefined : statuses.get(item.project._id);
        const mark = section.kind === "finished" ? undefined : projectListLeadingMark(item.project, status);
        return (
          <ProjectListItem
            row={item}
            leading={
              mark === "awaiting_answer" ? (
                <AwaitingAnswerMark />
              ) : mark === "running" ? (
                <WorkingMark />
              ) : section.kind === "app" ? null : (
                <RepoLogo logoUrl={item.repo.logoUrl} size={14} />
              )
            }
            status={status}
            grouping={grouping}
            onLongPress={() => onLongPress(item.project)}
          />
        );
      }}
      renderSectionFooter={({ section }) =>
        section.kind === "finished" ? (
          <FoldFooter open={section.open} count={finishedRows.length} empty="No finished projects" />
        ) : section.kind === "stage" ? (
          <FoldFooter open={section.open} count={section.count} empty="No projects" />
        ) : null
      }
      contentContainerStyle={{ paddingBottom: tabBarReserve(largerText, insets.bottom) }}
    />
  );
}

function ProjectSectionHeader({
  section,
  finishedCount,
  onToggle,
}: {
  section: Section;
  finishedCount: number;
  onToggle: () => void;
}) {
  const scheme = useScheme();
  switch (section.kind) {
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
    case "finished":
      return (
        <View className="mt-2 px-3">
          <FoldBandHeader label="Finished" count={finishedCount} noun="project" open={section.open} onToggle={onToggle} />
        </View>
      );
  }
}

function ProjectListItem({
  row: { project },
  leading,
  status,
  grouping,
  onLongPress,
}: {
  row: Row;
  leading: ReactNode;
  status: ProjectStatusRow | undefined;
  grouping: ProjectListGrouping;
  onLongPress: () => void;
}) {
  const router = useRouter();
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const pill = status === undefined ? undefined : projectListPill(status, grouping);
  const pillColor =
    pill === undefined || status === undefined
      ? theme.mutedForeground
      : pill.needsYou
        ? theme.warning
        : projectStageAppearance(status.stage, scheme).text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[displayTitle(project.title), pill?.label, project.hasUnread ? "Unread" : undefined].filter(Boolean).join(", ")}
      onPress={() => router.push({ pathname: "/project/[projectId]", params: { projectId: project._id, repo: project.repoId } })}
      onLongPress={onLongPress}
      className="min-h-11 flex-row items-center gap-2 px-4 active:opacity-70"
    >
      <View className="w-[18px] items-center">{leading}</View>
      <Text numberOfLines={1} className="font-instrument-sans min-w-0 flex-1 text-sm" style={{ color: theme.foreground }}>
        {displayTitle(project.title)}
      </Text>
      {project.hasUnread ? <View className="size-1.5 rounded-full" style={{ backgroundColor: theme.primary }} /> : null}
      {pill ? (
        <View className="rounded-md px-1.5 py-0.5" style={{ backgroundColor: withAlpha(pillColor, 0.15) }}>
          <Text
            className="font-instrument-sans-medium"
            style={{ fontSize: 11, lineHeight: 16, color: pillColor, fontWeight: "500", fontVariant: ["tabular-nums"] }}
          >
            {pill.label}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
