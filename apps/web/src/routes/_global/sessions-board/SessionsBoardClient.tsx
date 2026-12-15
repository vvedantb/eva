import { useState, type ReactNode } from "react";
import { m, AnimatePresence } from "motion/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import type { FunctionReturnType } from "convex/server";
import { api } from "@eva/backend";
import { parseAsString, useQueryState } from "nuqs";
import {
  CenteredSpinner,
  tokenTransition,
  EmptyState,
  Button,
} from "@vvedantb/ui";
import { IconChecklist, IconPlus } from "@tabler/icons-react";
import {
  TASK_TAGS,
  clearedQuickTaskFilter,
  clearedQuickTaskFilters,
  hasActiveQuickTaskFilters,
  quickTaskFilterChips,
  type QuickTaskFilterKey,
} from "@eva/shared";
import { AppFilter } from "@/lib/components/AppFilter";
import { ActiveFiltersBar } from "@/lib/components/ActiveFiltersBar";
import { PageWrapper } from "@/lib/components/PageWrapper";
import { QuickTaskModal, ImportLinearModal } from "@/lib/components/quick-tasks";
import { QuickTasksKanbanBoard } from "@/lib/components/quick-tasks/QuickTasksKanbanBoard";
import type { TaskPlacement } from "@/lib/components/quick-tasks/taskPlacement";
import { useListSelection } from "@/lib/components/quick-tasks/useListSelection";
import { useTaskArchive } from "@/lib/components/quick-tasks/_components/ArchiveTaskDialog";
import { useBulkRunTasks } from "@/lib/components/quick-tasks/RunTasksModal";
import { AppRepoScope } from "@/lib/contexts/RepoContext";
import { useAppFilter } from "@/lib/hooks/useAppFilter";
import { usePerAppRows } from "@eva/shared/appFilter";
import { useShortcut } from "@/lib/hotkeys/useShortcut";
import { mutationError, mutationSuccess } from "@/lib/utils/mutationToast";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";
import { repoHref } from "@/lib/utils/repoUrl";
import { sessionRowHref } from "@/lib/utils/sessionRowHref";
import { SESSIONS_BOARD_PATH } from "@/lib/components/sidebar/railViewPaths";
import { BoardToolbar } from "./_components/BoardToolbar";
import { BoardBulkBar, type BulkAction } from "./_components/BoardBulkBar";
import { BoardBulkModals } from "./_components/BoardBulkModals";
import {
  useQuickTaskColumns,
  useQuickTaskFilters,
  useQuickTaskTodoDrafts,
  type QuickTask as Task,
} from "@/lib/components/quick-tasks/boardFilters";

type Draft = FunctionReturnType<typeof api.agentTasks.listDrafts>[number];
type Project = FunctionReturnType<typeof api.projects.list>[number];
type Selection = ReturnType<typeof useListSelection<Task["_id"]>>;

function AppScope({ app, children }: { app: RepoWithLogo; children: ReactNode }) {
  return (
    <AppRepoScope key={app._id} app={app}>
      {children}
    </AppRepoScope>
  );
}

/**
 * Sessions → Board: the sessions of one app (or all apps) as kanban columns
 * by their task status. The app filter is the shared saved one. Cards open
 * the session.
 */
export function SessionsBoardClient() {
  const repos = useQuery(api.githubRepos.list, {});
  const appFilter = useAppFilter(repos);
  const repoIds = appFilter.apps?.map((app) => app._id);
  const columns = useQuickTaskColumns(repoIds);
  const tasks = columns.tasks;
  const drafts = usePerAppRows<Draft>(
    api.agentTasks.listDrafts,
    "quick-task-drafts",
    repoIds,
  );
  const projects = usePerAppRows<Project>(
    api.projects.list,
    "projects",
    repoIds,
  );
  const users = useQuery(api.users.listAll);
  const [draftParam, setDraftParam] = useQueryState("draft", parseAsString);
  const initialDraft = draftParam
    ? drafts?.find((draft) => draft._id === draftParam)
    : undefined;
  const [isCreating, setIsCreating] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [newTaskAppId, setNewTaskAppId] = useState<string | null>(null);
  const appById = new Map<string, RepoWithLogo>(
    (repos ?? []).map((repo) => [repo._id, repo]),
  );
  const appOf = (repoId: string | undefined) =>
    repoId === undefined ? undefined : appById.get(repoId);
  const newTaskApp =
    appOf(initialDraft?.repoId) ??
    (newTaskAppId ? appById.get(newTaskAppId) : undefined) ??
    appFilter.selected ??
    repos?.[0];
  const selection = useListSelection((tasks ?? []).map((task) => task._id));
  const [filters, setParams] = useQuickTaskFilters();
  const { q, user } = filters;

  const allTags = [
    ...new Set<string>([
      ...TASK_TAGS,
      ...(tasks ?? []).flatMap((task) => task.tags ?? []),
    ]),
  ].sort();
  const quickTasks = tasks ?? [];
  const todoDrafts = useQuickTaskTodoDrafts(repoIds ?? []);
  const hasQuickTasks =
    quickTasks.length > 0 || columns.total > 0 || todoDrafts.length > 0;
  const hasAnyTasks =
    hasQuickTasks ||
    (drafts ?? []).length > 0 ||
    filters.q.trim() !== "" ||
    hasActiveQuickTaskFilters(filters);
  const showApps = appFilter.selected === undefined && (repos?.length ?? 0) > 1;

  const placement: TaskPlacement = {
    repoIds: repoIds ?? [],
    hrefFor: (task) => {
      const app = appOf(task.repoId);
      if (!app) return SESSIONS_BOARD_PATH;
      return sessionRowHref(
        repoHref(app.owner, app.name, app.rootDirectory),
        task,
      );
    },
    appFor: showApps ? (task) => appOf(task.repoId) : undefined,
    scopeCard: (task, card) => {
      const app = appOf(task.repoId);
      return app ? <AppScope app={app}>{card}</AppScope> : card;
    },
    scrollKey: `sessions-board/${appFilter.value}`,
    oneAppActions: appFilter.selected !== undefined,
  };

  const userName = (id: string) => {
    const match = users?.find((u) => u._id === id);
    return match?.fullName ?? match?.firstName;
  };
  const activeFilterLabels = quickTaskFilterChips(filters, {
    user: userName,
  }).map((chip) => ({
    key: chip.key,
    label:
      chip.person === undefined ? (
        chip.text
      ) : (
        <>
          {chip.text}
          <span data-pii>{chip.person}</span>
        </>
      ),
  }));
  const clearAllFilters = () => setParams(clearedQuickTaskFilters());

  useShortcut("newQuickTask", (e) => {
    e.preventDefault();
    setIsCreating(true);
  });

  const closeNewTask = () => {
    setIsCreating(false);
    if (draftParam !== null) void setDraftParam(null);
  };

  return (
    <>
      <PageWrapper
        title="Board"
        fillHeight
        layout="flush"
        headerRight={
          <BoardToolbar
            leading={
              <AppFilter
                value={appFilter.value}
                onChange={appFilter.setValue}
                repos={repos ?? []}
              />
            }
            searchQuery={q}
            onSearchChange={(v) => setParams({ q: v ?? "" })}
            hasQuickTasks={hasAnyTasks}
            pending={tasks === undefined || drafts === undefined}
            isSelecting={selection.isSelecting}
            onStartSelecting={appFilter.selected ? selection.enter : undefined}
            onCreateTask={() => setIsCreating(true)}
            onImport={appFilter.selected ? () => setIsImporting(true) : undefined}
            users={users}
            userFilter={user}
            onUserFilterChange={(v) => setParams({ user: v })}
            allTags={allTags}
          />
        }
      >
        <div className="relative flex min-w-0 flex-1 min-h-0 flex-col overflow-hidden p-3 pt-0">
          {activeFilterLabels.length > 0 && (
            <ActiveFiltersBar
              filters={activeFilterLabels}
              onClearFilter={(key: QuickTaskFilterKey) =>
                setParams(clearedQuickTaskFilter(key))
              }
              onClearAll={clearAllFilters}
            />
          )}
          <AnimatePresence mode="wait" initial={false}>
            {tasks === undefined ? (
              <m.div
                key="board-loading"
                className="flex min-w-0 flex-1 min-h-0"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0 } }}
                transition={tokenTransition.base}
              >
                <CenteredSpinner label="Loading sessions" />
              </m.div>
            ) : !hasQuickTasks ? (
              <m.div
                key="board-empty"
                className="flex min-h-0 flex-1 items-center justify-center"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={tokenTransition.base}
              >
                <EmptyState.Root enter={!hasAnyTasks}>
                  <EmptyState.Icon icon={IconChecklist} size={24} />
                  <EmptyState.Title>
                    {hasAnyTasks ? "No matching sessions" : "No sessions"}
                  </EmptyState.Title>
                  {hasAnyTasks ? (
                    <EmptyState.Description>
                      Try clearing filters to see all sessions.
                    </EmptyState.Description>
                  ) : null}
                  <EmptyState.Actions>
                    <Button
                      size="sm"
                      onClick={
                        hasAnyTasks ? clearAllFilters : () => setIsCreating(true)
                      }
                      className="mt-6"
                    >
                      <IconPlus size={16} />
                      {hasAnyTasks ? "Clear filters" : "New session"}
                    </Button>
                  </EmptyState.Actions>
                </EmptyState.Root>
              </m.div>
            ) : (
              <m.div
                key="board-columns"
                className="flex min-w-0 flex-1 min-h-0"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={tokenTransition.base}
              >
                <QuickTasksKanbanBoard
                  columns={columns}
                  isSelecting={selection.isSelecting}
                  selectedIds={selection.selectedIds}
                  onToggleSelect={selection.toggle}
                  placement={placement}
                />
              </m.div>
            )}
          </AnimatePresence>
          {hasQuickTasks && appFilter.selected ? (
            <AppScope app={appFilter.selected}>
              <SingleAppBulkActions
                selection={selection}
                visibleTasks={quickTasks}
              />
            </AppScope>
          ) : null}
        </div>
      </PageWrapper>
      {(isCreating || initialDraft !== undefined) && newTaskApp ? (
        <AppRepoScope app={newTaskApp}>
          <QuickTaskModal
            key={initialDraft?._id ?? "new"}
            isOpen
            initialDraft={initialDraft}
            onClose={closeNewTask}
            users={users ?? undefined}
            projects={(projects ?? []).filter(
              (project) => project.repoId === newTaskApp._id,
            )}
            allTags={allTags}
            appPicker={
              (repos?.length ?? 0) > 1 && initialDraft === undefined ? (
                <AppFilter
                  allowAll={false}
                  value={newTaskApp._id}
                  onChange={setNewTaskAppId}
                  repos={repos ?? []}
                  className="h-7"
                />
              ) : undefined
            }
          />
        </AppRepoScope>
      ) : null}
      {isImporting && appFilter.selected ? (
        <AppScope app={appFilter.selected}>
          <ImportLinearModal isOpen onClose={() => setIsImporting(false)} />
        </AppScope>
      ) : null}
    </>
  );
}

function SingleAppBulkActions({
  selection,
  visibleTasks,
}: {
  selection: Selection;
  visibleTasks: Task[];
}) {
  const [activeBulkAction, setActiveBulkAction] = useState<BulkAction | null>(
    null,
  );
  const { archive: archiveTasks } = useTaskArchive();
  const runSelected = useBulkRunTasks();
  const { selectedIds } = selection;
  const exitSelectMode = () => {
    selection.exit();
    setActiveBulkAction(null);
  };
  return (
    <>
      <BoardBulkBar
        isSelecting={selection.isSelecting}
        selectedCount={selectedIds.size}
        totalCount={visibleTasks.length}
        onExitSelect={exitSelectMode}
        onSelectAll={() =>
          selection.selectAll(visibleTasks.map((task) => task._id))
        }
        onClearSelection={selection.clear}
        activeBulkAction={activeBulkAction}
        onSetBulkAction={setActiveBulkAction}
        onSkipConfirm={{
          archive: () => {
            void archiveTasks([...selectedIds]).then((archived) => {
              if (archived) exitSelectMode();
            });
          },
          run: () => {
            void runSelected(selectedIds).then(({ startedCount, count }) => {
              if (startedCount === count) {
                mutationSuccess(
                  `Started ${count} task${count === 1 ? "" : "s"}`,
                  "tasks-bulk-run",
                );
                exitSelectMode();
                return;
              }
              mutationError(
                startedCount === 0
                  ? "Couldn't start tasks"
                  : `Started ${startedCount} of ${count} tasks. ${count - startedCount} failed to start.`,
                "tasks-bulk-run",
              );
            });
          },
        }}
      />
      <BoardBulkModals
        activeBulkAction={activeBulkAction}
        onCloseBulkAction={() => setActiveBulkAction(null)}
        selectedTaskIds={selectedIds}
        selectedTasks={visibleTasks.filter((task) => selectedIds.has(task._id))}
        onSuccess={exitSelectMode}
      />
    </>
  );
}
