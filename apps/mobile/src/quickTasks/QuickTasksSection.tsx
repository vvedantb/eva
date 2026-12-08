import { api, type Id } from "@eva/backend";
import {
  QUICK_TASK_LIST_DEFAULTS,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
  TASK_TAGS,
  clearedQuickTaskFilters,
  hasActiveQuickTaskFilters,
  perRepoQueryCache,
  quickTaskTodoDrafts,
  runAllPlan,
  startAll,
  type QuickTaskListFilters,
} from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { usePerAppRows } from "@eva/shared/appFilter";
import {
  quickTaskColumnSize,
  quickTaskCountLabel,
  useQuickTaskColumns,
  type QuickTaskColumns,
  type QuickTaskPageRow,
} from "@eva/shared/quickTaskColumns";
import type { RailView } from "@eva/shared/railView";
import type { PagedColumn } from "@eva/shared/pagedColumns";
import { IconChecklist, IconPlayerPlay, IconPlus, IconSearch } from "@tabler/icons-react-native";
import { tabBarReserve } from "@vvedantb/native-ui/floating";
import { impactHaptic } from "@vvedantb/native-ui/haptics";
import { Button, ConfirmDialog, EmptyState, HeaderIconButton, SkeletonList, SkeletonRow } from "@vvedantb/native-ui/primitives";
import { useLargerText } from "@vvedantb/native-ui/theme";
import { SearchInput } from "@vvedantb/native-ui/search-input";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQueries, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { useEffect, useState, type ReactNode } from "react";
import { BackHandler, FlatList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearImportSheet } from "@/quickTasks/LinearImportSheet";
import { ActiveFiltersBar, QuickTaskOptionsButton } from "@/quickTasks/QuickTaskListOptions";
import { QuickTaskBulkBar } from "@/quickTasks/QuickTaskBulk";
import type { QuickTaskDraft } from "@/quickTasks/DraftsMenu";
import { QuickTaskDraftRow, QuickTaskRow } from "@/quickTasks/QuickTaskRow";
import { useQuickTaskActions } from "@/quickTasks/useQuickTaskActions";
import { BoardColumn, BoardScroller } from "@/ui/BoardColumns";
import { CardGap, FoldFooter } from "@/ui/FoldHeader";
import { appIds, useAppFilter, type App } from "@/ui/AppFilter";
import { useScheme } from "@/ui/theme";
import { LIST_WINDOW } from "@/ui/listWindow";


type QuickTask = QuickTaskPageRow;
type Project = FunctionReturnType<typeof api.projects.list>[number];

const draftMarkQueries = perRepoQueryCache<typeof api.drafts.listMarks, Id<"githubRepos">>();

function useDraftCommentTaskIds(repoIds: readonly Id<"githubRepos">[]): Set<string> {
  const results: Record<string, { taskIds: Id<"agentTasks">[] } | Error | undefined> = useQueries(
    draftMarkQueries(api.drafts.listMarks, "quick-task-draft-marks", repoIds),
  );
  return new Set(Object.values(results).flatMap((marks) => (marks === undefined || marks instanceof Error ? [] : marks.taskIds)));
}
type ListItem = { kind: "draft"; draft: QuickTaskDraft } | { kind: "task"; task: QuickTask };

/** The new-task screen, on the app the filter picked (else the screen's own pick), as the web "New Task". */
export function useQuickTaskRepo() {
  const router = useRouter();
  const { selected } = useAppFilter();
  return {
    openNew: () =>
      router.push(selected ? { pathname: "/quick-task/new", params: { repoId: selected._id } } : "/quick-task/new"),
  };
}

/**
 * The web Quick Tasks kanban at phone width, for one app or all (the app
 * filter, as the web; the per-app lists join, on "All apps" each row names
 * its app, and select waits for one app, as the web bulk actions). It draws
 * the Sessions `header` with its options button (`QuickTaskOptionsButton`:
 * view, app, import, sort and filters), so the button shows while the apps
 * load too. Below: the search field and its "Filtered by" chips, then the
 * board as the project Tasks board (`BoardScroller`): a column per shown
 * status in workflow order, side by side and snapping sideways, each with
 * its label, count and own scrolling task rows, or "No tasks". To Do starts
 * with the user's own drafts (`QuickTaskDraftRow`): a tap opens the draft in
 * the new-task screen; drafts take no menu, select or Run All. To Do's
 * header carries the web "Run" (Run All) when it has tasks; a long press on a row opens the web row menu as a sheet
 * (`useQuickTaskActions`). It opens as the web does: the repo's quick tasks
 * (never a project's), recently updated first (`QUICK_TASK_LIST_DEFAULTS`). Each status loads in
 * pages on the server with the list's search, filters and sort (`useQuickTaskColumns`, as the web);
 * a column's "Load more", or scrolling to its end, loads its next page. "Select" in a row's menu starts the web select
 * mode with its bulk bar (`QuickTaskBulkBar`). No archived view, as the web
 * (#1637). Drag between statuses is not here.
 */
export function QuickTasksSection({
  header,
  onViewChange,
}: {
  header: (options: ReactNode) => ReactNode;
  onViewChange: (view: RailView) => void;
}) {
  const appFilter = useAppFilter();
  const { repos, apps, selected: oneApp } = appFilter;
  const [filters, setFilters] = useState<QuickTaskListFilters>(QUICK_TASK_LIST_DEFAULTS);
  const [importing, setImporting] = useState(false);
  const [searching, setSearching] = useState(false);
  const foreground = EVA_THEME[useScheme()].foreground;
  const columns = useQuickTaskColumns(apps ? appIds(apps) : undefined, filters);
  const users = useQuery(api.users.listAll, {});
  const allTags = [...new Set([...TASK_TAGS, ...(columns.tasks ?? []).flatMap((task) => task.tags ?? [])])].sort();
  const changeFilters = (patch: Partial<QuickTaskListFilters>) => setFilters({ ...filters, ...patch });

  return (
    <>
      {header(
        <>
          <HeaderIconButton label="Search tasks" onPress={() => setSearching(true)}>
            <IconSearch size={18} color={foreground} />
          </HeaderIconButton>
          <QuickTaskOptionsButton
            filters={filters}
            onChange={changeFilters}
            users={users}
            allTags={allTags}
            apps={repos && repos.length > 0 ? { repos, selected: oneApp, onChange: appFilter.setValue } : undefined}
            onImport={oneApp ? () => setImporting(true) : undefined}
            onViewChange={onViewChange}
          />
        </>,
      )}
      {oneApp ? <LinearImportSheet open={importing} onOpenChange={setImporting} repoId={oneApp._id} /> : null}
      {repos === undefined || apps === undefined ? (
        <QuickTaskPlaceholders />
      ) : repos.length === 0 ? (
        <EmptyState icon={IconChecklist} title="No repos" description="Connect a repo on the web. It shows up here." />
      ) : (
        <View key={appFilter.value} className="flex-1">
          <QuickTaskList
            repos={repos}
            repoIds={appIds(apps)}
            oneApp={oneApp}
            appOf={appFilter.showApp ? appFilter.appOf : undefined}
            columns={columns}
            filters={filters}
            onFiltersChange={changeFilters}
            searching={searching}
            onSearchingChange={setSearching}
            users={users}
            allTags={allTags}
          />
        </View>
      )}
    </>
  );
}

function QuickTaskList({
  repos,
  repoIds,
  oneApp,
  appOf,
  columns,
  filters,
  onFiltersChange: changeFilters,
  searching,
  onSearchingChange,
  users,
  allTags,
}: {
  repos: App[];
  repoIds: Id<"githubRepos">[];
  oneApp: App | undefined;
  appOf?: (repoId: string | undefined) => App | undefined;
  columns: QuickTaskColumns;
  filters: QuickTaskListFilters;
  onFiltersChange: (patch: Partial<QuickTaskListFilters>) => void;
  searching: boolean;
  onSearchingChange: (searching: boolean) => void;
  users: FunctionReturnType<typeof api.users.listAll> | undefined;
  allTags: string[];
}) {
  const { openNew } = useQuickTaskRepo();
  const tasks = columns.tasks;
  const drafts = usePerAppRows<QuickTaskDraft>(api.agentTasks.listDrafts, "quick-task-drafts", repoIds);
  const draftTaskIds = useDraftCommentTaskIds(repoIds);
  const projects = usePerAppRows<Project>(api.projects.list, "projects", repoIds);
  const currentUserId = useQuery(api.auth.me, {});
  const startExecution = useMutation(api.agentTasks.startExecution);
  const [runAllOpen, setRunAllOpen] = useState(false);
  const [runningAll, setRunningAll] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<Id<"agentTasks">>>(new Set());
  const exitSelect = () => {
    setSelecting(false);
    setSelected(new Set());
  };
  const actions = useQuickTaskActions({
    repos,
    users,
    projects,
    onSelect: oneApp
      ? (task) => {
          impactHaptic("light");
          setSelecting(true);
          setSelected(new Set([task._id]));
        }
      : undefined,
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
  const shown = tasks ?? [];
  const liveDrafts = drafts ?? [];
  const shownDrafts = quickTaskTodoDrafts(liveDrafts, filters);
  const shownStatuses = TASK_STATUSES.filter((status) => filters.statuses.includes(status));
  const hasAnyTasks =
    shown.length > 0 ||
    columns.total > 0 ||
    liveDrafts.length > 0 ||
    filters.q.trim() !== "" ||
    hasActiveQuickTaskFilters(filters);
  const errors = new Set<string>(
    (tasks ?? []).filter((task) => task.hasFailedRun).map((task) => task._id),
  );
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
      {searching || filters.q !== "" ? (
        <View className="px-4 pb-2">
          <SearchInput
            size="md"
            autoFocus
            value={filters.q}
            onChange={(q) => changeFilters({ q })}
            onClear={() => onSearchingChange(false)}
            onBlur={() => {
              if (filters.q === "") onSearchingChange(false);
            }}
            label="Search tasks"
            placeholder="Search tasks..."
            returnKeyType="search"
          />
        </View>
      ) : null}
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
        <BoardScroller>
          {shownStatuses.map((status) => {
            const column = columns.column(status);
            const rows: ListItem[] = [
              ...(status === "todo" ? shownDrafts.map((draft): ListItem => ({ kind: "draft", draft })) : []),
              ...column.rows.map((task): ListItem => ({ kind: "task", task })),
            ];
            const size = quickTaskColumnSize(columns.count(status), column.rows.length, status === "todo" ? shownDrafts.length : 0);
            const label = TASK_STATUS_LABELS[status];
            return (
              <BoardColumn
                key={status}
                label={label}
                count={quickTaskCountLabel(size)}
                accessibilityLabel={`${label}, ${quickTaskCountLabel(size)} ${size.count === 1 && !size.capped ? "task" : "tasks"}`}
                trailing={
                  status === "todo" && todoCount > 0 ? (
                    <Button
                      size="sm"
                      fullWidth={false}
                      accessibilityLabel="Run All"
                      loading={runningAll}
                      disabled={runningAll}
                      leftIcon={<IconPlayerPlay size={14} color={EVA_THEME[scheme].primaryForeground} />}
                      onPress={() => setRunAllOpen(true)}
                      className="mr-2"
                    >
                      Run
                    </Button>
                  ) : undefined
                }
              >
                <FlatList
                  {...LIST_WINDOW}
                  nestedScrollEnabled
                  data={rows}
                  onEndReached={() => {
                    if (column.status === "canLoadMore") column.loadMore();
                  }}
                  keyExtractor={(item) => (item.kind === "draft" ? item.draft._id : item.task._id)}
                  keyboardShouldPersistTaps="handled"
                  ListEmptyComponent={<FoldFooter open count={0} empty="No tasks" />}
                  ListFooterComponent={<LoadMoreTasks column={column} />}
                  ItemSeparatorComponent={CardGap}
                  renderItem={({ item }) => {
                    if (item.kind === "draft") return <QuickTaskDraftRow draft={item.draft} app={appOf?.(item.draft.repoId)} />;
                    const { task } = item;
                    return (
                      <QuickTaskRow
                        task={task}
                        status={status}
                        hasError={errors.has(task._id)}
                        hasDraftComment={draftTaskIds.has(task._id)}
                        creator={users?.find((user) => user._id === task.createdBy)}
                        app={appOf?.(task.repoId)}
                        onLongPress={() => actions.openSheet(task)}
                        selection={selecting ? { checked: selected.has(task._id), onToggle: () => toggleSelected(task._id) } : undefined}
                      />
                    );
                  }}
                  contentContainerStyle={{ paddingHorizontal: 4, paddingBottom: tabBarReserve(largerText, insets.bottom) }}
                />
              </BoardColumn>
            );
          })}
        </BoardScroller>
      )}
      {actions.dialogs}
      <Tabs.Screen options={{ tabBarStyle: selecting ? { display: "none" } : undefined }} />
      {oneApp ? (
        <QuickTaskBulkBar
          repoId={oneApp._id}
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
      ) : null}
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
