import { api } from "@eva/backend";
import { repoDisplayLabel } from "@eva/shared";
import { usePerAppRows } from "@eva/shared/appFilter";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { projectListLeadingMark, projectListPill } from "@eva/shared/projectView";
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
import { FoldBandHeader, FoldFooter } from "@/ui/FoldHeader";
import { displayTitle } from "@/ui/format";
import { LIST_WINDOW } from "@/ui/listWindow";
import { RepoLogo } from "@/ui/RepoLogo";
import { AwaitingAnswerMark, WorkingMark } from "@/ui/RowStatus";
import { useScheme } from "@/ui/theme";

type ProjectListRow = FunctionReturnType<typeof api.projects.list>[number];
type ProjectStatusRow = FunctionReturnType<typeof api.projects.listStatusesForRepo>[number];
type Row = { project: ProjectListRow; repo: App };
type Section =
  | { key: string; kind: "app"; repo: App; label: string; open: boolean; data: Row[] }
  | { key: "finished"; kind: "finished"; open: boolean; data: Row[] };

const closedProjectGroups = persistedIdSet("projectGroupsClosed");

/**
 * The web Projects sidebar's List at phone width: each shown app with
 * projects as a folding group of flat rows (mark, title, unread dot, and
 * "N need you" or the stage), then Finished (archived projects across the
 * apps, newest first, folded until opened; its count shows while folded). Apps start open, as the phone
 * Sessions list; a tap opens the project.
 */
export function ProjectsAppList({ apps, placeholder }: { apps: App[]; placeholder: ReactNode }) {
  const largerText = useLargerText();
  const insets = useSafeAreaInsets();
  const ids = apps.map((app) => app._id);
  const projects = usePerAppRows<ProjectListRow>(api.projects.list, "projects", ids);
  const statusRows = usePerAppRows<ProjectStatusRow>(api.projects.listStatusesForRepo, "project-statuses", ids);
  const [closed, toggleClosed] = closedProjectGroups.useSet("all");
  const [finishedOpen, setFinishedOpen] = useState(false);
  const archived = usePerAppRows<ProjectListRow>(api.projects.listArchived, "archived-projects", ids);
  const statuses = new Map<string, ProjectStatusRow>((statusRows ?? []).map((row) => [row.projectId, row]));
  const appById = new Map<string, App>(apps.map((app) => [app._id, app]));
  const rowsOf = (list: ProjectListRow[]): Row[] =>
    list.flatMap((project) => {
      const repo = appById.get(project.repoId);
      return repo ? [{ project, repo }] : [];
    });

  if (projects === undefined) return placeholder;
  const appSections: Section[] = apps.flatMap((repo) => {
    const rows = rowsOf(projects.filter((project) => project.repoId === repo._id));
    if (rows.length === 0) return [];
    const open = !closed.has(repo._id);
    return [{ key: repo._id, kind: "app", repo, label: repoDisplayLabel(repo), open, data: open ? rows : [] }];
  });
  const finishedRows = rowsOf(archived ?? []).sort((a, b) => (b.project.archivedAt ?? 0) - (a.project.archivedAt ?? 0));
  const sections: Section[] = [
    ...appSections,
    { key: "finished", kind: "finished", open: finishedOpen, data: finishedOpen ? finishedRows : [] },
  ];

  return (
    <SectionList
      {...LIST_WINDOW}
      sections={sections}
      keyExtractor={(row) => row.project._id}
      stickySectionHeadersEnabled={false}
      renderSectionHeader={({ section }) =>
        section.kind === "app" ? (
          <AppGroupHeader
            repo={section.repo}
            label={section.label}
            open={section.open}
            onToggle={() => toggleClosed(section.repo._id)}
          />
        ) : (
          <View className="mt-2 px-3">
            <FoldBandHeader
              label="Finished"
              count={finishedRows.length}
              noun="project"
              open={finishedOpen}
              onToggle={() => setFinishedOpen(!finishedOpen)}
            />
          </View>
        )
      }
      ItemSeparatorComponent={ListDivider}
      renderItem={({ item, section }) => {
        const status = statuses.get(item.project._id);
        const mark = projectListLeadingMark(item.project, status);
        return (
          <ProjectListItem
            row={item}
            leading={
              section.kind === "finished" ? (
                <RepoLogo logoUrl={item.repo.logoUrl} size={14} />
              ) : mark === "awaiting_answer" ? (
                <AwaitingAnswerMark />
              ) : mark === "running" ? (
                <WorkingMark />
              ) : null
            }
            status={section.kind === "finished" ? undefined : status}
          />
        );
      }}
      renderSectionFooter={({ section }) =>
        section.kind === "finished" ? (
          <FoldFooter open={section.open} count={finishedRows.length} empty="No finished projects" />
        ) : null
      }
      contentContainerStyle={{ paddingBottom: tabBarReserve(largerText, insets.bottom) }}
    />
  );
}

function ProjectListItem({
  row: { project },
  leading,
  status,
}: {
  row: Row;
  leading: ReactNode;
  status: ProjectStatusRow | undefined;
}) {
  const router = useRouter();
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const pill = status === undefined ? undefined : projectListPill(status);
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
      className="min-h-11 flex-row items-center gap-2 px-4 active:opacity-70"
    >
      <View className="w-[18px] items-center">{leading}</View>
      <Text
        numberOfLines={1}
        className="font-instrument-sans min-w-0 flex-1 text-sm"
        style={{ color: theme.foreground }}
      >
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
