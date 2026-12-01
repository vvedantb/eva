import { api, type Id } from "@eva/backend";
import {
  QUICK_TASK_LIST_DEFAULTS,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
  TASK_TAGS,
  clearedQuickTaskFilters,
  hasActiveQuickTaskFilters,
  quickTaskTodoDrafts,
  runAllPlan,
  startAll,
  type DisplayTaskStatus,
  type QuickTaskListFilters,
} from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { useQuickTaskColumns, type QuickTaskPageRow } from "@eva/shared/quickTaskColumns";
import type { PagedColumn } from "@eva/shared/pagedColumns";
import { IconChecklist, IconPlayerPlay, IconPlus } from "@tabler/icons-react-native";
import { tabBarReserve } from "@vvedantb/native-ui/floating";
import { impactHaptic } from "@vvedantb/native-ui/haptics";
import { Button, ConfirmDialog, EmptyState, SkeletonList, SkeletonRow } from "@vvedantb/native-ui/primitives";
import { useLargerText } from "@vvedantb/native-ui/theme";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { useEffect, useState } from "react";
import { BackHandler, SectionList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearImportSheet } from "@/quickTasks/LinearImportSheet";
import { ActiveFiltersBar, QuickTaskToolbar } from "@/quickTasks/QuickTaskListOptions";
import { QuickTaskBulkBar } from "@/quickTasks/QuickTaskBulk";
import type { QuickTaskDraft } from "@/quickTasks/DraftsMenu";
import { QuickTaskDraftRow, QuickTaskRow } from "@/quickTasks/QuickTaskRow";
import { statusAppearance } from "@/quickTasks/statusAppearance";
import { useQuickTaskActions } from "@/quickTasks/useQuickTaskActions";
import { CardGap, FoldFooter, FoldHeader } from "@/ui/FoldHeader";
import { persistedIdSet } from "@/storage/persistedStore";
import { RepoPicker, useRepoParam } from "@/ui/RepoPicker";
import { useScheme } from "@/ui/theme";
import { LIST_WINDOW } from "@/ui/listWindow";

const closedQuickTaskStatuses = persistedIdSet("quickTaskStatusesClosed");

type Repo = FunctionReturnType<typeof api.githubRepos.list>[number];
type QuickTask = QuickTaskPageRow;
type ListItem = { kind: "draft"; draft: QuickTaskDraft } | { kind: "task"; task: QuickTask };

/** The Quick Tasks repo (`useRepoParam`), and the new-task screen on it. */
export function useQuickTaskRepo() {
  const router = useRouter();
  const { repos, repo, setRepo } = useRepoParam();
  return {
    repos,
    repo,
    setRepo,
    openNew: () =>
      router.push(repo ? { pathname: "/quick-task/new", params: { repoId: repo._id } } : "/quick-task/new"),
  };
}

/**
 * The web Quick Tasks list view at phone width, for one repo: the repo
 * picker, the toolbar (search and the Options sheet: sort and filters, the
 * web `QuickTasksToolbar`) and its "Filtered by" chips, then a collapsible
 * section per shown status (icon, label, count) in workflow order, each with
 * its task rows or "No tasks". To Do starts with the user's own drafts
 * (`QuickTaskDraftRow`, counted in its header): a tap opens the draft in the
 * new-task screen; drafts take no menu, select or Run All. To Do carries
 * the web "Run" (Run All) when it has tasks; a long press on a row opens the web row menu as a sheet
 * (`useQuickTaskActions`). It opens as the web does: the repo's quick tasks
 * (never a project's), recently updated first (`QUICK_TASK_LIST_DEFAULTS`). Each status loads in
 * pages on the server with the list's search, filters and sort (`useQuickTaskColumns`, as the web);
 * a section's "Load more", or scrolling to the list's end, loads its next page. "Select" in a row's menu starts the web select
 * mode with its bulk bar (`QuickTaskBulkBar`). No archived view, as the web
 * (#1637). The web kanban, drag between sections and "Import from Linear" are
 * not here.
 */
export function QuickTasksSection() {
  const { repos, repo, setRepo } = useQuickTaskRepo();
  if (repos === undefined) return <QuickTaskPlaceholders />;
  if (!repo) {
    return <EmptyState icon={IconChecklist} title="No repos" description="Connect a repo on the web. It shows up here." />;
  }
  return (
    <View className="flex-1">
      <View className="px-4">
        <RepoPicker repos={repos} value={repo} onChange={setRepo} />
      </View>
      <QuickTaskList key={repo._id} repo={repo} />
    </View>
  );
}

function QuickTaskList({ repo }: { repo: Repo }) {
  const { openNew } = useQuickTaskRepo();
  const [filters, setFilters] = useState<QuickTaskListFilters>(QUICK_TASK_LIST_DEFAULTS);
  const columns = useQuickTaskColumns([repo._id], filters);
  const tasks = columns.tasks;
  const drafts = useQuery(api.agentTasks.listDrafts, { repoId: repo._id });
  const errorTaskIds = useQuery(
    api.agentTasks.getTaskIdsWithFailedRun,
    tasks ? { repoId: repo._id, taskIds: tasks.map((task) => task._id) } : "skip",
  );
  const draftMarks = useQuery(api.drafts.listMarks, { repoId: repo._id });
  const users = useQuery(api.users.listAll, {});
  const projects = useQuery(api.projects.list, { repoId: repo._id });
  const currentUserId = useQuery(api.auth.me, {});
  const startExecution = useMutation(api.agentTasks.startExecution);
  const [closed, toggle] = closedQuickTaskStatuses.useSet("all");
  const [runAllOpen, setRunAllOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [runningAll, setRunningAll] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<Id<"agentTasks">>>(new Set());
  const exitSelect = () => {
    setSelecting(false);
    setSelected(new Set());
  };
  const actions = useQuickTaskActions({
    repo,
    users,
    projects,
    onSelect: (task) => {
      impactHaptic("light");
      setSelecting(true);
      setSelected(new Set([task._id]));
    },
  });
  const largerText = useLargerText();
  const insets = useSafeAreaInsets();
  const scheme = useScheme();

  useEffect(() => {
    if (!selecting) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      setSelecting(false);
      setSelected(new Set());
      return true;
    });
    return () => subscription.remove();
  }, [selecting]);

  const toggleSelected = (id: Id<"agentTasks">) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };
  const changeFilters = (patch: Partial<QuickTaskListFilters>) => setFilters({ ...filters, ...patch });
  const shown = tasks ?? [];
  const liveDrafts = drafts ?? [];
  const shownDrafts = quickTaskTodoDrafts(liveDrafts, filters);
  const allTags = [...new Set([...TASK_TAGS, ...shown.flatMap((task) => task.tags ?? [])])].sort();
  const sections = TASK_STATUSES.filter((status) => filters.statuses.includes(status)).map((status) => ({
    status,
    column: columns.column(status),
    total: columns.count(status)?.count,
  }));
  const hasAnyTasks =
    shown.length > 0 ||
    columns.total > 0 ||
    liveDrafts.length > 0 ||
    filters.q.trim() !== "" ||
    hasActiveQuickTaskFilters(filters);
  const errors = new Set<string>(errorTaskIds ?? []);
  const draftTaskIds = new Set<string>(draftMarks?.taskIds ?? []);
  const todoCount = shown.filter((task) => task.status === "todo").length;
  const plan = runAllPlan(shown, currentUserId);
  const runAll = async () => {
    setRunningAll(true);
    const failed = await startAll(plan.owned, (task) => startExecution({ id: task._id }));
    if (failed > 0) toast.error(`Could not start ${failed} of ${plan.owned.length} tasks.`);
    setRunningAll(false);
  };

  if (tasks !== undefined && !hasAnyTasks) {
    return (
      <EmptyState
        icon={IconChecklist}
        title="No quick tasks"
        description="Quick tasks are standalone tasks not tied to a feature. Create one for small, one-off work."
        action={
          <Button
            size="sm"
            fullWidth={false}
            leftIcon={<IconPlus size={16} color={EVA_THEME[scheme].primaryForeground} />}
            onPress={openNew}
          >
            Create Quick Task
          </Button>
        }
      />
    );
  }

  return (
    <View className="flex-1">
      <QuickTaskToolbar filters={filters} onChange={changeFilters} users={users} allTags={allTags} onImport={() => setImporting(true)} />
      <LinearImportSheet open={importing} onOpenChange={setImporting} repoId={repo._id} />
      <ActiveFiltersBar filters={filters} onChange={changeFilters} users={users} />
      {tasks === undefined ? (
        <QuickTaskPlaceholders />
      ) : shown.length === 0 && shownDrafts.length === 0 ? (
        <EmptyState
          icon={IconChecklist}
          title="No matching quick tasks"
          action={
            <Button
              size="sm"
              fullWidth={false}
              leftIcon={<IconPlus size={16} color={EVA_THEME[scheme].primaryForeground} />}
              onPress={() => changeFilters(clearedQuickTaskFilters())}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <SectionList
          {...LIST_WINDOW}
          sections={sections.map((section) => {
            const open = !closed.has(section.status);
            const drafts = section.status === "todo" ? shownDrafts.map((draft): ListItem => ({ kind: "draft", draft })) : [];
            const rows: ListItem[] = [...drafts, ...section.column.rows.map((task): ListItem => ({ kind: "task", task }))];
            return {
              status: section.status,
              column: section.column,
              count: (section.total ?? section.column.rows.length) + drafts.length,
              open,
              data: open ? rows : [],
            };
          })}
          onEndReached={() => {
            const last = sections.findLast((section) => !closed.has(section.status) && section.column.status === "canLoadMore");
            last?.column.loadMore();
          }}
          keyExtractor={(item) => (item.kind === "draft" ? item.draft._id : item.task._id)}
          keyboardShouldPersistTaps="handled"
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => (
            <StatusHeader
              status={section.status}
              count={section.count}
              open={section.open}
              onToggle={() => toggle(section.status)}
              onRunAll={section.status === "todo" && todoCount > 0 ? () => setRunAllOpen(true) : undefined}
              runningAll={runningAll}
            />
          )}
          ItemSeparatorComponent={CardGap}
          renderItem={({ item, section }) => {
            if (item.kind === "draft") return <QuickTaskDraftRow draft={item.draft} />;
            const { task } = item;
            return (
              <QuickTaskRow
                task={task}
                status={section.status}
                hasError={errors.has(task._id)}
                hasDraftComment={draftTaskIds.has(task._id)}
                creator={users?.find((user) => user._id === task.createdBy)}
                onLongPress={() => actions.openSheet(task)}
                selection={selecting ? { checked: selected.has(task._id), onToggle: () => toggleSelected(task._id) } : undefined}
              />
            );
          }}
          renderSectionFooter={({ section }) => (
            <>
              {section.open ? <LoadMoreTasks column={section.column} /> : null}
              <FoldFooter open={section.open} count={section.count} empty="No tasks" />
            </>
          )}
          contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: tabBarReserve(largerText, insets.bottom) }}
        />
      )}
      {actions.dialogs}
      <Tabs.Screen options={{ tabBarStyle: selecting ? { display: "none" } : undefined }} />
      <QuickTaskBulkBar
        repoId={repo._id}
        isSelecting={selecting}
        selected={selected}
        tasks={shown}
        totalCount={shown.length}
        users={users}
        projects={projects}
        allTags={allTags}
        currentUserId={currentUserId}
        onExitSelect={exitSelect}
        onSelectAll={() => setSelected(new Set(shown.map((task) => task._id)))}
        onClearSelection={() => setSelected(new Set())}
      />
      <RunAllDialog
        open={runAllOpen}
        onOpenChange={setRunAllOpen}
        ownedCount={plan.owned.length}
        skippedCount={plan.skippedCount}
        onConfirm={() => void runAll()}
      />
    </View>
  );
}

function LoadMoreTasks({ column }: { column: PagedColumn<QuickTask> }) {
  if (column.status !== "canLoadMore" && column.status !== "loadingMore") return null;
  return (
    <Button
      size="sm"
      variant="secondary"
      fullWidth={false}
      loading={column.status === "loadingMore"}
      disabled={column.status === "loadingMore"}
      onPress={column.loadMore}
      className="mt-2 self-center"
    >
      Load more
    </Button>
  );
}

function QuickTaskPlaceholders() {
  const card = EVA_THEME[useScheme()].card;
  return (
    <SkeletonList
      label="Loading quick tasks"
      divided={false}
      className="px-3"
      renderRow={(row) => (
        <View className="mb-2 rounded-lg" style={{ backgroundColor: card }}>
          <SkeletonRow index={row} lines={2} trailing={false} minHeight={72} className="px-3" />
        </View>
      )}
    />
  );
}

function RunAllDialog({
  open,
  onOpenChange,
  ownedCount,
  skippedCount,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ownedCount: number;
  skippedCount: number;
  onConfirm: () => void;
}) {
  const theme = EVA_THEME[useScheme()];
  const plural = (count: number) => (count === 1 ? "" : "s");
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Run All Tasks"
      description={
        ownedCount > 0 ? (
          <>
            {`Eva will run and complete ${ownedCount} task${plural(ownedCount)} you created.`}
            {skippedCount > 0 ? (
              <Text style={{ color: theme.warning }}>
                {`\n\n${skippedCount} task${plural(skippedCount)} created by others will be skipped. Only the task owner can run Eva.`}
              </Text>
            ) : null}
            {"\n\nIf there is an issue, Eva will return the task to To Do with a red border.\n\nIf successful, she will move it to Code Review."}
          </>
        ) : (
          "Only the task owner can run Eva. None of the todo tasks were created by you."
        )
      }
      confirmLabel="Run All"
      confirmDisabled={ownedCount === 0}
      onConfirm={onConfirm}
    />
  );
}

function StatusHeader({
  status,
  count,
  open,
  onToggle,
  onRunAll,
  runningAll,
}: {
  status: DisplayTaskStatus;
  count: number;
  open: boolean;
  onToggle: () => void;
  onRunAll?: () => void;
  runningAll: boolean;
}) {
  const scheme = useScheme();
  const { icon, text } = statusAppearance(status, scheme);
  return (
    <FoldHeader
      icon={icon}
      color={text}
      label={TASK_STATUS_LABELS[status]}
      count={count}
      noun="task"
      open={open}
      onToggle={onToggle}
      trailing={
        onRunAll ? (
          <Button
            size="sm"
            fullWidth={false}
            accessibilityLabel="Run All"
            loading={runningAll}
            disabled={runningAll}
            leftIcon={<IconPlayerPlay size={14} color={EVA_THEME[scheme].primaryForeground} />}
            onPress={onRunAll}
            className="mr-2 self-center"
          >
            Run
          </Button>
        ) : undefined
      }
    />
  );
}
