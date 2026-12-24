import { api, type Id } from "@eva/backend";
import {
  QUICK_TASK_LIST_DEFAULTS,
  BOARD_COLUMNS,
  BOARD_COLUMN_LABELS,
  TASK_TAGS,
  clearedQuickTaskFilters,
  firstNameFromUser,
  groupByReviewer,
  hasActiveQuickTaskFilters,
  needsYouHint,
  quickTaskTodoDrafts,
  reviewGroupLabel,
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
import { IconChecklist, IconPlayerPlay, IconPlus } from "@tabler/icons-react-native";
import { tabBarReserve } from "@vvedantb/native-ui/floating";
import { impactHaptic } from "@vvedantb/native-ui/haptics";
import { Button, ConfirmDialog, EmptyState } from "@vvedantb/native-ui/primitives";
import { useLargerText, withAlpha } from "@vvedantb/native-ui/theme";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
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
import { META_TEXT, QuickTaskDraftRow, QuickTaskRow } from "@/quickTasks/QuickTaskRow";
import { statusAppearance } from "@/quickTasks/statusAppearance";
import { useQuickTaskActions } from "@/quickTasks/useQuickTaskActions";
import { BoardColumn, BoardScroller } from "@/ui/BoardColumns";
import { CardGap, FoldFooter } from "@/ui/FoldHeader";
import { appIds, useAppFilter, type App } from "@/ui/AppFilter";
import { HeaderSearchButton, HeaderSearchField } from "@/ui/HeaderSearch";
import { useScheme } from "@/ui/theme";
import { LIST_WINDOW } from "@/ui/listWindow";


type QuickTask = QuickTaskPageRow;
type Project = FunctionReturnType<typeof api.projects.list>[number];

type ListItem =
  | { kind: "draft"; draft: QuickTaskDraft }
  | { kind: "reviewer"; key: string; title: string; count: number; oldest: string }
  | { kind: "task"; task: QuickTask };

export function useOpenNewWork() {
  const router = useRouter();
  const { selected } = useAppFilter();
  return () =>
    router.push(selected ? { pathname: "/session/new", params: { repoId: selected._id } } : "/session/new");
}

export function SessionsBoard({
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
  const columns = useQuickTaskColumns(apps ? appIds(apps) : undefined, filters);
  const users = useQuery(api.users.listAll, {});
  const allTags = [...new Set([...TASK_TAGS, ...(columns.tasks ?? []).flatMap((task) => task.tags ?? [])])].sort();
  const changeFilters = (patch: Partial<QuickTaskListFilters>) => setFilters({ ...filters, ...patch });

  return (
    <>
      {header(
        <>
          <HeaderSearchButton label="Search tasks" onPress={() => setSearching(true)} />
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
      {repos === undefined || apps === undefined ? null : repos.length === 0 ? (
        <EmptyState icon={IconChecklist} title="No repos" description="Connect a repo on the web. It shows up here." />
      ) : (
        <View key={appFilter.value} className="flex-1">
          <BoardColumns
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

function BoardColumns({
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
  const openNew = useOpenNewWork();
  const tasks = columns.tasks;
  const drafts = usePerAppRows<QuickTaskDraft>(api.sessions.listDrafts, "session-drafts", repoIds);
  const projects = usePerAppRows<Project>(api.projects.list, "projects", repoIds);
  const currentUserId = useQuery(api.auth.me, {});
  const startExecution = useMutation(api.sessions.startExecution);
  const [runAllOpen, setRunAllOpen] = useState(false);
  const [runningAll, setRunningAll] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<Id<"sessions">>>(new Set());
  const exitSelect = () => {
    setSelecting(false);
    setSelected(new Set());
  };
  const actions = useQuickTaskActions({
    repos,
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

  const toggleSelected = (id: Id<"sessions">) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };
  const nameOf = (userId: string) => {
    const user = users?.find((entry) => entry._id === userId);
    return user ? (firstNameFromUser(user) ?? undefined) : undefined;
  };
  const shown = tasks ?? [];
  const liveDrafts = drafts ?? [];
  const shownDrafts = quickTaskTodoDrafts(liveDrafts, filters);
  const shownStatuses = BOARD_COLUMNS.filter((status) => filters.statuses.includes(status));
  const hasAnyTasks =
    shown.length > 0 ||
    columns.total > 0 ||
    liveDrafts.length > 0 ||
    filters.q.trim() !== "" ||
    hasActiveQuickTaskFilters(filters);
  const errors = new Set<string>(
    (tasks ?? []).filter((task) => task.hasFailedRun).map((task) => task._id),
  );
  const todoCount = shown.filter((task) => task.workStatus === "todo").length;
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
        title="No sessions yet"
        action={
          <Button
            size="sm"
            fullWidth={false}
            leftIcon={<IconPlus size={16} color={EVA_THEME[scheme].primaryForeground} />}
            onPress={openNew}
          >
            New Session
          </Button>
        }
      />
    );
  }

  return (
    <View className="flex-1">
      <HeaderSearchField
        value={filters.q}
        onChange={(q) => changeFilters({ q })}
        searching={searching}
        onSearchingChange={onSearchingChange}
        label="Search tasks"
      />
      <ActiveFiltersBar filters={filters} onChange={changeFilters} users={users} />
      {tasks === undefined ? null : shown.length === 0 && shownDrafts.length === 0 ? (
        <EmptyState
          icon={IconChecklist}
          title="No matching sessions"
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
              ...(status === "in_review"
                ? reviewItems(column.rows, currentUserId, nameOf)
                : column.rows.map((task): ListItem => ({ kind: "task", task }))),
            ];
            const size = quickTaskColumnSize(columns.count(status), column.rows.length, status === "todo" ? shownDrafts.length : 0);
            const label = BOARD_COLUMN_LABELS[status];
            return (
              <BoardColumn
                key={status}
                label={label}
                appearance={statusAppearance(status, scheme)}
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
                  keyExtractor={(item) => (item.kind === "draft" ? item.draft._id : item.kind === "reviewer" ? item.key : item.task._id)}
                  keyboardShouldPersistTaps="handled"
                  ListEmptyComponent={<FoldFooter open count={0} empty="No tasks" />}
                  ListFooterComponent={<LoadMoreTasks column={column} />}
                  ItemSeparatorComponent={CardGap}
                  renderItem={({ item }) => {
                    if (item.kind === "draft") return <QuickTaskDraftRow draft={item.draft} app={appOf?.(item.draft.repoId)} />;
                    if (item.kind === "reviewer") return <ReviewerHeader title={item.title} count={item.count} oldest={item.oldest} />;
                    const { task } = item;
                    return (
                      <QuickTaskRow
                        task={task}
                        status={status}
                        awaitingHint={needsYouHint(task.review, currentUserId, nameOf)}
                        hasError={errors.has(task._id)}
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
          projects={projects}
          allTags={allTags}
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

function reviewItems(
  rows: QuickTask[],
  viewerId: string | undefined,
  nameOf: (userId: string) => string | undefined,
): ListItem[] {
  return groupByReviewer(rows, viewerId).flatMap((group): ListItem[] => [
    {
      kind: "reviewer",
      key: `waiting-on-${group.userId}`,
      count: group.rows.length,
      ...reviewGroupLabel(group, viewerId, nameOf, Date.now()),
    },
    ...group.rows.map((task): ListItem => ({ kind: "task", task })),
  ]);
}

function ReviewerHeader({ title, count, oldest }: { title: string; count: number; oldest: string }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  return (
    <View className="flex-row items-baseline justify-between gap-2 px-1 pt-1.5">
      <Text numberOfLines={1} className="font-instrument-sans-medium min-w-0 flex-1" style={{ ...META_TEXT, fontWeight: "500", color: muted }}>
        {`${title}  `}
        <Text style={{ color: withAlpha(muted, 0.7), fontVariant: ["tabular-nums"] }}>{count}</Text>
      </Text>
      <Text className="font-instrument-sans" style={{ ...META_TEXT, color: withAlpha(muted, 0.7), fontVariant: ["tabular-nums"] }}>
        {oldest}
      </Text>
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
            {"\n\nA task whose run fails gets a red border."}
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
