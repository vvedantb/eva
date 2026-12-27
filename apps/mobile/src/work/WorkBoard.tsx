import { api, type Id } from "@eva/backend";
import {
  QUICK_TASK_LIST_DEFAULTS,
  BOARD_COLUMNS,
  BOARD_COLUMN_LABELS,
  TASK_TAGS,
  clearedQuickTaskFilters,
  firstNameByUserId,
  boardCards,
  boardProjects,
  boardReviewGroups,
  hasActiveQuickTaskFilters,
  needsYouHint,
  quickTaskTodoDrafts,
  runAllPlan,
  startAll,
  type BoardCard,
  type BoardShow,
  type QuickTaskListFilters,
} from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { usePerAppRows } from "@eva/shared/appFilter";
import { useAppProjectRows, type AppProjectRow } from "@eva/shared/workRows";
import {
  quickTaskColumnSize,
  quickTaskCountLabel,
  useQuickTaskColumns,
  type QuickTaskColumns,
  type QuickTaskPageRow,
} from "@eva/shared/quickTaskColumns";
import type { PagedColumn } from "@eva/shared/pagedColumns";
import { IconLayoutKanban, IconPlayerPlay, IconPlus } from "@tabler/icons-react-native";
import { tabBarReserve } from "@vvedantb/native-ui/floating";
import { impactHaptic } from "@vvedantb/native-ui/haptics";
import { Button, ConfirmDialog, EmptyState } from "@vvedantb/native-ui/primitives";
import { useLargerText, withAlpha } from "@vvedantb/native-ui/theme";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Tabs } from "expo-router/js-tabs";
import { useEffect, useState, type ReactNode } from "react";
import { BackHandler, FlatList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearImportSheet } from "@/quickTasks/LinearImportSheet";
import { ActiveFiltersBar, QuickTaskOptionsButton } from "@/quickTasks/QuickTaskListOptions";
import { QuickTaskBulkBar } from "@/quickTasks/QuickTaskBulk";
import type { QuickTaskDraft } from "@/quickTasks/DraftsMenu";
import { META_TEXT, QuickTaskDraftRow, QuickTaskRow } from "@/quickTasks/QuickTaskRow";
import { ProjectBoardCard } from "@/projects/ProjectBoardCard";
import { useProjectActions } from "@/projects/useProjectActions";
import { statusAppearance } from "@/quickTasks/statusAppearance";
import { useQuickTaskActions } from "@/quickTasks/useQuickTaskActions";
import { BoardColumn, BoardScroller } from "@/ui/BoardColumns";
import { persistedIdSet } from "@/storage/persistedStore";
import { CardGap, FoldBandHeader, FoldFooter } from "@/ui/FoldHeader";
import { ReviewerHeader, reviewerItem, type ReviewerItem } from "@/ui/ReviewerHeader";
import { appIds, useAppFilter, type App } from "@/ui/AppFilter";
import { HeaderSearchButton, HeaderSearchField } from "@/ui/HeaderSearch";
import { useScheme } from "@/ui/theme";
import { LIST_WINDOW } from "@/ui/listWindow";
import { useOpenNewWork } from "@/work/useOpenNewWork";
import type { WorkView } from "@/work/workViews";

type QuickTask = QuickTaskPageRow;
type Card = BoardCard<QuickTask, AppProjectRow>;

type ListItem =
  | { kind: "draft"; draft: QuickTaskDraft }
  | ReviewerItem
  | { kind: "section"; key: string; label: string; count: string; open: boolean }
  | { kind: "card"; card: Card };

const foldedSections = persistedIdSet("boardFolded");

/** The Work tab's board, as the web Board: projects and standalone sessions by status, projects first. */
export function WorkBoard({
  initialShow,
  header,
  onViewChange,
}: {
  initialShow: BoardShow;
  header: (options: ReactNode) => ReactNode;
  onViewChange: (view: WorkView) => void;
}) {
  const appFilter = useAppFilter();
  const { repos, apps, selected: oneApp } = appFilter;
  const [filters, setFilters] = useState<QuickTaskListFilters>({ ...QUICK_TASK_LIST_DEFAULTS, show: initialShow });
  const [importing, setImporting] = useState(false);
  const [searching, setSearching] = useState(false);
  const columns = useQuickTaskColumns(apps ? appIds(apps) : undefined, filters);
  const projects = useAppProjectRows(apps ? appIds(apps) : undefined);
  const users = useQuery(api.users.listAll, {});
  const allTags = [
    ...new Set([
      ...TASK_TAGS,
      ...(columns.tasks ?? []).flatMap((task) => task.tags ?? []),
      ...(projects ?? []).flatMap(({ project }) => project.tags ?? []),
    ]),
  ].sort();
  const changeFilters = (patch: Partial<QuickTaskListFilters>) => setFilters({ ...filters, ...patch });

  return (
    <>
      {header(
        <>
          <HeaderSearchButton label="Search board" onPress={() => setSearching(true)} />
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
        <EmptyState icon={IconLayoutKanban} title="No repos" description="Connect a repo on the web. It shows up here." />
      ) : (
        <View key={appFilter.value} className="flex-1">
          <BoardColumns
            repos={repos}
            repoIds={appIds(apps)}
            oneApp={oneApp}
            appOf={appFilter.showApp ? appFilter.appOf : undefined}
            columns={columns}
            projects={projects}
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
  projects,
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
  projects: AppProjectRow[] | undefined;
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
  const allProjects = projects?.map(({ project }) => project);
  const shownProjects = boardProjects(projects ?? [], filters);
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
  const [folded, toggleFold] = foldedSections.useSet("board");
  const actions = useQuickTaskActions({
    repos,
    projects: allProjects,
    onSelect: oneApp
      ? (task) => {
          impactHaptic("light");
          setSelecting(true);
          setSelected(new Set([task._id]));
        }
      : undefined,
  });
  const projectActions = useProjectActions({ repos, users });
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
  const names = new Map<string, string>(firstNameByUserId(users ?? []));
  const nameOf = (userId: string) => names.get(userId);
  const shown = tasks ?? [];
  const liveDrafts = drafts ?? [];
  const cards: Card[] = boardCards(shownProjects, shown);
  const shownDrafts = quickTaskTodoDrafts(liveDrafts, filters);
  const shownStatuses = BOARD_COLUMNS.filter((status) => filters.statuses.includes(status));
  const hasAnyTasks =
    cards.length > 0 ||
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

  const loaded = tasks !== undefined && projects !== undefined;
  if (loaded && !hasAnyTasks) {
    return (
      <EmptyState
        icon={IconLayoutKanban}
        title="No work yet"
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
        label="Search board"
      />
      <ActiveFiltersBar filters={filters} onChange={changeFilters} users={users} />
      {!loaded ? null : cards.length === 0 && shownDrafts.length === 0 ? (
        <EmptyState
          icon={IconLayoutKanban}
          title="No matching work"
          action={
            <Button
              size="sm"
              fullWidth={false}
              leftIcon={<IconPlus size={16} color={EVA_THEME[scheme].primaryForeground} />}
              onPress={() => changeFilters({ ...clearedQuickTaskFilters(), q: "" })}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <BoardScroller>
          {shownStatuses.map((status) => {
            const column = columns.column(status);
            const inColumn = cards.filter((card) => card.column === status);
            const projectCards = inColumn.filter((card) => card.kind === "project");
            const draftRows = status === "todo" ? shownDrafts : [];
            const sessionSize = quickTaskColumnSize(columns.count(status), column.rows.length, draftRows.length);
            const split = status !== "in_review" && projectCards.length > 0 && sessionSize.count > 0;
            const section = (kind: "projects" | "sessions", count: string, items: ListItem[]): ListItem[] => {
              if (!split) return items;
              const key = `${status}:${kind}`;
              const open = !folded.has(key);
              return [{ kind: "section", key, label: kind === "projects" ? "Projects" : "Sessions", count, open }, ...(open ? items : [])];
            };
            const sessionsHidden = split && folded.has(`${status}:sessions`);
            const rows: ListItem[] =
              status === "in_review"
                ? reviewItems(cards, currentUserId, nameOf, folded)
                : [
                    ...section("projects", String(projectCards.length), projectCards.map(cardItem)),
                    ...section("sessions", quickTaskCountLabel(sessionSize), [
                      ...draftRows.map((draft): ListItem => ({ kind: "draft", draft })),
                      ...inColumn.filter((card) => card.kind === "session").map(cardItem),
                    ]),
                  ];
            const size = quickTaskColumnSize(columns.count(status), column.rows.length, projectCards.length + draftRows.length);
            const label = BOARD_COLUMN_LABELS[status];
            return (
              <BoardColumn
                key={status}
                label={label}
                appearance={statusAppearance(status, scheme)}
                count={quickTaskCountLabel(size)}
                accessibilityLabel={`${label}, ${quickTaskCountLabel(size)} ${size.count === 1 && !size.capped ? "item" : "items"}`}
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
                    if (column.status === "canLoadMore" && !sessionsHidden) column.loadMore();
                  }}
                  keyExtractor={(item) => (item.kind === "draft" ? item.draft._id : item.kind === "card" ? item.card._id : item.key)}
                  keyboardShouldPersistTaps="handled"
                  ListEmptyComponent={<FoldFooter open count={0} empty="No items" />}
                  ListFooterComponent={sessionsHidden ? undefined : <LoadMoreTasks column={column} />}
                  ItemSeparatorComponent={CardGap}
                  renderItem={({ item }) => {
                    if (item.kind === "draft") return <QuickTaskDraftRow draft={item.draft} app={appOf?.(item.draft.repoId)} />;
                    if (item.kind === "reviewer") return <ReviewerHeader item={item} onToggle={() => toggleFold(`in_review:${item.key}`)} />;
                    if (item.kind === "section") {
                      return <FoldBandHeader label={item.label} count={item.count} noun="item" open={item.open} onToggle={() => toggleFold(item.key)} />;
                    }
                    const { card } = item;
                    if (card.kind === "project") {
                      const { project } = card.row;
                      return (
                        <View pointerEvents={selecting ? "none" : "auto"} style={{ opacity: selecting ? 0.5 : 1 }}>
                          <ProjectBoardCard
                            row={card.row}
                            users={users}
                            stage={status}
                            awaitingHint={needsYouHint(card.review, currentUserId, nameOf)}
                            app={appOf?.(project.repoId)}
                            onLongPress={() => projectActions.openSheet(project)}
                          />
                        </View>
                      );
                    }
                    const task = card.session;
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
      {projectActions.dialogs}
      <Tabs.Screen options={{ tabBarStyle: selecting ? { display: "none" } : undefined }} />
      {oneApp ? (
        <QuickTaskBulkBar
          repoId={oneApp._id}
          isSelecting={selecting}
          selected={selected}
          tasks={shown}
          totalCount={shown.length}
          projects={allProjects}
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

const cardItem = (card: Card): ListItem => ({ kind: "card", card });

function reviewItems(
  cards: Card[],
  viewerId: string | undefined,
  nameOf: (userId: string) => string | undefined,
  folded: ReadonlySet<string>,
): ListItem[] {
  return boardReviewGroups(cards, viewerId).flatMap((group): ListItem[] => {
    const open = !folded.has(`in_review:waiting-on-${group.userId}`);
    return [reviewerItem(group, viewerId, nameOf, open), ...(open ? group.rows.map(cardItem) : [])];
  });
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
