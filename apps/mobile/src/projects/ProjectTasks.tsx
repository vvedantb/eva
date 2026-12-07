import { api } from "@eva/backend";
import { repoDisplayLabel } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  PROJECT_TASK_DISPLAY_STATUSES,
  PROJECT_TASK_DISPLAY_STATUS_LABELS,
  PROJECT_TASK_LAYOUTS,
  PROJECT_TASK_LAYOUT_LABELS,
  projectStatusCountsLine,
  projectStatusFromRows,
  projectPullRequestsNewestFirst,
  projectTaskStatusSections,
  projectTaskSummaryLine,
  type ProjectTaskLayout,
  type ProjectTaskView,
} from "@eva/shared/projectView";
import { IconLayoutList } from "@tabler/icons-react-native";
import { EmptyState, SkeletonList, SkeletonRow } from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { FlatList, ScrollView, SectionList, Text, useWindowDimensions, View } from "react-native";
import { z } from "zod";
import { ProjectProgress } from "@/projects/ProjectProgress";
import { ProjectTaskPrRow, ProjectTaskRow } from "@/projects/ProjectTaskRow";
import { useProjectTaskNotes, type ProjectTaskListRow } from "@/projects/useProjectStatus";
import { jsonParser, persistedIdSet, persistedStore } from "@/storage/persistedStore";
import { useQuickTaskActions } from "@/quickTasks/useQuickTaskActions";
import { FoldBandHeader, FoldFooter } from "@/ui/FoldHeader";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { useScheme, XS_TRACKING } from "@/ui/theme";
import { LIST_WINDOW } from "@/ui/listWindow";

const toggledProjectTaskStatuses = persistedIdSet("projectTaskDisplayStatusesToggled");
const projectTaskLayout = persistedStore<ProjectTaskLayout>("projectTaskLayout", "list", jsonParser(z.enum(PROJECT_TASK_LAYOUTS)));
const BOARD_GAP = 8;

type Project = NonNullable<FunctionReturnType<typeof api.projects.get>>;
type Repo = FunctionReturnType<typeof api.githubRepos.list>[number];
type User = FunctionReturnType<typeof api.users.listAll>[number];
type ProjectPr = FunctionReturnType<typeof api.pullRequests.listForProject>[number];
type Item = { kind: "task"; row: ProjectTaskListRow; view: ProjectTaskView } | { kind: "pr"; pr: ProjectPr };

const PULL_REQUESTS = "pull_requests";

/**
 * The web project Tasks panel at phone width: a thin progress bar and the
 * counts as one muted line, then a collapsible group per display status
 * that has tasks, Needs you, Working, Idle, Archived
 * (`projectTaskStatusSections`; Archived starts folded, and holds the tasks
 * archived on their own, whose menu offers Unarchive), and the tasks'
 * Pull requests: every task's PRs, one row each, newest first. Rows are flat (`ProjectTaskRow`, `ProjectTaskPrRow`).
 * A List / Board switch (kept on the device, as the web `?taskView=`) shows
 * the same groups as board columns instead: one per display status, paged
 * sideways, each scrolling on its own; the board has no Pull requests.
 * No "+": people ask Eva in her chat for new tasks. An archived project's
 * list is read-only: no row menu.
 */
export function ProjectTasks({
  project,
  repo,
  users,
  tasks,
  failedTaskIds,
}: {
  project: Project;
  repo: Repo;
  users: User[] | undefined;
  tasks: ProjectTaskListRow[] | undefined;
  failedTaskIds: ReadonlySet<string>;
}) {
  const scheme = useScheme();
  const muted = EVA_THEME[scheme].mutedForeground;
  const projects = useQuery(api.projects.list, { repoId: repo._id });
  const repos = useQuery(api.githubRepos.list, {});
  const notesByTask = useProjectTaskNotes(project._id);
  const archivedTasks = useQuery(api.agentTasks.listByProject, { projectId: project._id, archived: true });
  const projectPrs = useQuery(api.pullRequests.listForProject, { projectId: project._id });
  const actions = useQuickTaskActions({ repos: [repo], users, projects });
  const [toggled, toggle] = toggledProjectTaskStatuses.useSet("all");
  const layout = projectTaskLayout.useValue("all");
  const { width } = useWindowDimensions();
  const sections = tasks === undefined ? [] : projectTaskStatusSections(tasks, failedTaskIds, archivedTasks ?? []);

  if (tasks === undefined) {
    return (
      <SkeletonList
        label="Loading tasks"
        divided={false}
        className="px-3"
        renderRow={(row) => <SkeletonRow index={row} lines={2} trailing={false} minHeight={44} className="px-2" />}
      />
    );
  }
  const live = project.archivedAt === undefined;
  const reposById = new Map((repos ?? []).map((entry) => [String(entry._id), entry]));
  const numIdById = new Map([...tasks, ...(archivedTasks ?? [])].map((task) => [String(task._id), task.numId]));
  const pullRequests = projectPullRequestsNewestFirst(projectPrs ?? []);
  const status = projectStatusFromRows(tasks, failedTaskIds);
  const groups = [
    ...sections.map((section) => ({
      key: section.status,
      label: PROJECT_TASK_DISPLAY_STATUS_LABELS[section.status],
      noun: "task",
      defaultOpen: section.defaultOpen,
      items: section.tasks.map(({ row, view }): Item => ({ kind: "task", row, view })),
    })),
    ...(pullRequests.length > 0
      ? [{ key: PULL_REQUESTS, label: "Pull requests", noun: "PR", defaultOpen: true, items: pullRequests.map((pr): Item => ({ kind: "pr", pr })) }]
      : []),
  ];
  const summary =
    sections.length > 0 ? (
      <View className="gap-2 px-1 pb-3 pt-1">
        <ProjectProgress status={status} thin />
        <Text
          className="font-instrument-sans"
          style={{ fontSize: 12, lineHeight: 16, letterSpacing: XS_TRACKING, color: muted, fontVariant: ["tabular-nums"] }}
        >
          {projectStatusCountsLine(status.counts)}
        </Text>
        <SegmentedTabs
          value={layout}
          options={PROJECT_TASK_LAYOUTS.map((value) => ({ value, label: PROJECT_TASK_LAYOUT_LABELS[value] }))}
          onChange={(value) => projectTaskLayout.set("all", value)}
        />
      </View>
    ) : undefined;
  const lineFor = (row: ProjectTaskListRow, view: ProjectTaskView) => {
    const otherRepo = row.repoId !== undefined && row.repoId !== project.repoId ? reposById.get(String(row.repoId)) : undefined;
    return projectTaskSummaryLine(row, view, {
      notes: notesByTask.get(row._id),
      failed: failedTaskIds.has(row._id),
      otherRepoLabel: otherRepo ? repoDisplayLabel(otherRepo) : undefined,
      numIdOf: (taskId) => numIdById.get(taskId),
    });
  };

  const renderTask = (row: ProjectTaskListRow, view: ProjectTaskView) => (
    <ProjectTaskRow task={row} view={view} line={lineFor(row, view)} onLongPress={live ? () => actions.openSheet(row) : undefined} />
  );

  if (layout === "board" && sections.length > 0) {
    const columnWidth = Math.round(width * 0.82);
    return (
      <>
        <View className="flex-1">
          <View className="px-3">{summary}</View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={columnWidth + BOARD_GAP}
            decelerationRate="fast"
            contentContainerStyle={{ gap: BOARD_GAP, paddingHorizontal: 12, paddingBottom: 24 }}
            className="flex-1"
          >
            {PROJECT_TASK_DISPLAY_STATUSES.map((columnStatus) => {
              const items = sections.find((section) => section.status === columnStatus)?.tasks ?? [];
              return (
                <View
                  key={columnStatus}
                  accessibilityLabel={`${PROJECT_TASK_DISPLAY_STATUS_LABELS[columnStatus]}, ${items.length} ${items.length === 1 ? "task" : "tasks"}`}
                  className="rounded-xl"
                  style={{ width: columnWidth, backgroundColor: withAlpha(EVA_THEME[scheme].muted, 0.4) }}
                >
                  <View className="min-h-11 flex-row items-center gap-1.5 pl-3">
                    <Text className="font-instrument-sans text-xs" style={{ color: muted }}>
                      {PROJECT_TASK_DISPLAY_STATUS_LABELS[columnStatus]}
                    </Text>
                    <Text className="flex-1 font-instrument-sans text-xs" style={{ color: withAlpha(muted, 0.6), fontVariant: ["tabular-nums"] }}>
                      {items.length}
                    </Text>
                  </View>
                  <FlatList
                    {...LIST_WINDOW}
                    nestedScrollEnabled
                    data={items}
                    keyExtractor={(item) => `task:${item.row._id}`}
                    renderItem={({ item }) => renderTask(item.row, item.view)}
                    contentContainerStyle={{ paddingHorizontal: 4, paddingBottom: 8 }}
                  />
                </View>
              );
            })}
          </ScrollView>
        </View>
        {actions.dialogs}
      </>
    );
  }

  return (
    <>
      <SectionList
        {...LIST_WINDOW}
        sections={groups.map((group) => {
          const open = group.defaultOpen !== toggled.has(group.key);
          return { ...group, count: group.items.length, open, data: open ? group.items : [] };
        })}
        keyExtractor={(item) => (item.kind === "pr" ? `pr:${item.pr._id}` : `task:${item.row._id}`)}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={summary}
        renderSectionHeader={({ section }) => {
          return (
            <FoldBandHeader
              label={section.label}
              count={section.count}
              noun={section.noun}
              open={section.open}
              onToggle={() => toggle(section.key)}
            />
          );
        }}
        renderItem={({ item }) =>
          item.kind === "pr" ? <ProjectTaskPrRow pr={item.pr} /> : renderTask(item.row, item.view)
        }
        ListEmptyComponent={<EmptyState icon={IconLayoutList} title="No tasks" />}
        renderSectionFooter={({ section }) => <FoldFooter open={section.open} count={section.count} empty="No tasks" />}
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 24 }}
      />
      {actions.dialogs}
    </>
  );
}
