import { useState, type ReactNode } from "react";
import { m, AnimatePresence } from "motion/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { CenteredSpinner, tokenTransition } from "@vvedantb/ui";
import {
  TASK_TAGS,
  boardProjects,
  clearedQuickTaskFilter,
  clearedQuickTaskFilters,
  hasActiveQuickTaskFilters,
  quickTaskFilterChips,
  type QuickTaskFilterKey,
} from "@eva/shared";
import { useAppProjectRows } from "@eva/shared/workRows";
import { ActiveFiltersBar } from "@/lib/components/ActiveFiltersBar";
import { AppFilter } from "@/lib/components/AppFilter";
import { useNewWork } from "@/lib/components/new-work/useNewWork";
import { PageWrapper } from "@/lib/components/PageWrapper";
import { NewProjectDialog } from "@/lib/components/projects/NewProjectDialog";
import type { ProjectPlacement } from "@/lib/components/projects/projectPlacement";
import { ImportLinearModal } from "@/lib/components/quick-tasks";
import {
  useQuickTaskColumns,
  useQuickTaskFilters,
  useQuickTaskTodoDrafts,
} from "@/lib/components/quick-tasks/boardFilters";
import type { TaskPlacement } from "@/lib/components/quick-tasks/taskPlacement";
import { useListSelection } from "@/lib/components/quick-tasks/useListSelection";
import { BOARD_PATH } from "@/lib/components/sidebar/workViewPaths";
import { AppRepoScope } from "@/lib/contexts/RepoContext";
import { useAppFilter } from "@/lib/hooks/useAppFilter";
import { entityPathSegment } from "@/lib/numId";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";
import { repoHref } from "@/lib/utils/repoUrl";
import { sessionRowHref } from "@/lib/utils/sessionRowHref";
import { ProjectArchiveDialog } from "@/routes/_repo/$owner/$repo/projects/_components/ProjectArchiveDialog";
import { useProjectArchive } from "@/routes/_repo/$owner/$repo/projects/_components/useProjectArchive";
import { BoardEmpty } from "./_components/BoardEmpty";
import { BoardToolbar } from "./_components/BoardToolbar";
import { ProjectsBulkBar } from "./_components/ProjectsBulkBar";
import { SessionBulkActions } from "./_components/SessionBulkActions";
import { WorkBoard, type BoardSelecting } from "./_components/WorkBoard";

function AppScope({ app, children }: { app: RepoWithLogo; children: ReactNode }) {
  return (
    <AppRepoScope key={app._id} app={app}>
      {children}
    </AppRepoScope>
  );
}

const appHref = (app: RepoWithLogo) =>
  repoHref(app.owner, app.name, app.rootDirectory);

/** Every app's projects and standalone sessions by status. */
export function BoardClient() {
  const repos = useQuery(api.githubRepos.list, {});
  const appFilter = useAppFilter(repos);
  const repoIds = appFilter.apps?.map((app) => app._id);
  const [filters, setParams] = useQuickTaskFilters();
  const { q, user, show } = filters;
  const columns = useQuickTaskColumns(repoIds);
  const drafts = useQuickTaskTodoDrafts(repoIds ?? []);
  const projectRows = useAppProjectRows(repoIds);
  const users = useQuery(api.users.listAll);
  const newWork = useNewWork();
  const [openDialog, setOpenDialog] = useState<"import" | "new-project" | null>(
    null,
  );

  const isLoading = columns.tasks === undefined || projectRows === undefined;
  const sessions = columns.tasks ?? [];
  const projects = boardProjects(projectRows ?? [], filters);
  const sessionSelection = useListSelection(sessions.map((task) => task._id));
  const projectSelection = useListSelection(
    projects.map(({ project }) => project._id),
  );
  const projectArchive = useProjectArchive(
    (id) => projectRows?.find(({ project }) => project._id === id)?.project.repoId,
    projectSelection.exit,
  );
  const selectable: BoardSelecting =
    show === "projects"
      ? { kind: "projects", selection: projectSelection }
      : appFilter.selected
        ? { kind: "sessions", selection: sessionSelection }
        : { kind: "none" };
  const isSelecting =
    selectable.kind !== "none" && selectable.selection.isSelecting;

  const appById = new Map<string, RepoWithLogo>(
    (repos ?? []).map((repo) => [repo._id, repo]),
  );
  const appOf = (repoId: string | undefined) =>
    repoId === undefined ? undefined : appById.get(repoId);
  const showApps = appFilter.selected === undefined && (repos?.length ?? 0) > 1;
  const placement: TaskPlacement = {
    repoIds: repoIds ?? [],
    hrefFor: (task) => {
      const app = appOf(task.repoId);
      return app ? sessionRowHref(appHref(app), task) : BOARD_PATH;
    },
    appFor: showApps ? (task) => appOf(task.repoId) : undefined,
    scopeCard: (task, card) => {
      const app = appOf(task.repoId);
      return app ? <AppScope app={app}>{card}</AppScope> : card;
    },
    scrollKey: `board/${appFilter.value}/${show}`,
    oneAppActions: appFilter.selected !== undefined,
  };
  const projectPlacement: ProjectPlacement = {
    hrefFor: (project) => {
      const app = appOf(project.repoId);
      const segment = entityPathSegment(project);
      return app && segment ? `${appHref(app)}/projects/${segment}` : BOARD_PATH;
    },
    appFor: showApps ? (project) => appOf(project.repoId) : undefined,
  };

  const hasShownWork =
    sessions.length > 0 ||
    columns.total > 0 ||
    drafts.length > 0 ||
    projects.length > 0;
  const isFiltered = q.trim() !== "" || hasActiveQuickTaskFilters(filters);
  const allTags = [
    ...new Set<string>([
      ...TASK_TAGS,
      ...sessions.flatMap((task) => task.tags ?? []),
      ...(projectRows ?? []).flatMap(({ project }) => project.tags ?? []),
    ]),
  ].sort();

  const userName = (id: string) => {
    const match = users?.find((u) => u._id === id);
    return match?.fullName ?? match?.firstName;
  };
  const chips = quickTaskFilterChips(filters, { user: userName }).map((chip) => ({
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
            hasWork={hasShownWork || isFiltered}
            pending={isLoading}
            isSelecting={isSelecting}
            onStartSelecting={
              selectable.kind === "none" ? undefined : selectable.selection.enter
            }
            onImport={
              appFilter.selected ? () => setOpenDialog("import") : undefined
            }
            users={users}
            userFilter={user}
            onUserFilterChange={(v) => setParams({ user: v })}
            allTags={allTags}
          />
        }
      >
        <div className="relative flex min-w-0 flex-1 min-h-0 flex-col overflow-hidden p-3 pt-0">
          {chips.length > 0 && (
            <ActiveFiltersBar
              filters={chips}
              onClearFilter={(key: QuickTaskFilterKey) =>
                setParams(clearedQuickTaskFilter(key))
              }
              onClearAll={() => setParams(clearedQuickTaskFilters())}
            />
          )}
          <AnimatePresence mode="wait" initial={false}>
            <m.div
              key={isLoading ? "loading" : hasShownWork ? "columns" : "empty"}
              className="flex min-w-0 flex-1 min-h-0 items-stretch justify-center"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0 } }}
              transition={tokenTransition.base}
            >
              {isLoading ? (
                <CenteredSpinner label="Loading board" />
              ) : hasShownWork ? (
                <WorkBoard
                  columns={columns}
                  projects={projects}
                  selecting={isSelecting ? selectable : { kind: "none" }}
                  placement={placement}
                  projectPlacement={projectPlacement}
                  onArchiveProject={projectArchive.requestSingle}
                />
              ) : (
                <div className="flex items-center">
                  <BoardEmpty
                    show={show}
                    isFiltered={
                      isFiltered &&
                      !(show === "projects" && projectRows.length === 0)
                    }
                    onClearFilters={() =>
                      setParams({ ...clearedQuickTaskFilters(), q: "" })
                    }
                    onNewSession={() =>
                      newWork.open(
                        appFilter.selected
                          ? { repoId: appFilter.selected._id }
                          : {},
                      )
                    }
                    onNewProject={() => setOpenDialog("new-project")}
                  />
                </div>
              )}
            </m.div>
          </AnimatePresence>
          {show !== "projects" && appFilter.selected ? (
            <AppScope app={appFilter.selected}>
              <SessionBulkActions
                selection={sessionSelection}
                visibleTasks={sessions}
              />
            </AppScope>
          ) : null}
          {show === "projects" ? (
            <ProjectsBulkBar
              isSelecting={projectSelection.isSelecting}
              selectedCount={projectSelection.selectedIds.size}
              totalCount={projects.length}
              onExitSelect={projectSelection.exit}
              onSelectAll={() =>
                projectSelection.selectAll(
                  projects.map(({ project }) => project._id),
                )
              }
              onClearSelection={projectSelection.clear}
              onArchive={() =>
                projectArchive.requestBulk([...projectSelection.selectedIds])
              }
            />
          ) : null}
        </div>
      </PageWrapper>
      {openDialog === "import" && appFilter.selected ? (
        <AppScope app={appFilter.selected}>
          <ImportLinearModal isOpen onClose={() => setOpenDialog(null)} />
        </AppScope>
      ) : null}
      {openDialog === "new-project" ? (
        <NewProjectDialog onClose={() => setOpenDialog(null)} />
      ) : null}
      <ProjectArchiveDialog
        target={projectArchive.target}
        onClose={projectArchive.close}
        onConfirm={projectArchive.confirm}
        isArchiving={projectArchive.isArchiving}
      />
    </>
  );
}
