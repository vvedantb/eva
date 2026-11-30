import { useState } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useQueries } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api, type Id } from "@eva/backend";
import { AppRepoScope } from "@/lib/contexts/RepoContext";
import { PageWrapper } from "@/lib/components/PageWrapper";
import { AppFilter } from "@/lib/components/AppFilter";
import type { ProjectPlacement } from "@/lib/components/projects/projectPlacement";
import { useAppFilter } from "@/lib/hooks/useAppFilter";
import { entityPathSegment } from "@/lib/numId";
import { encodeRepoParam, repoHref } from "@/lib/utils/repoUrl";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";
import {
  Button,
  CenteredSpinner,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  TabsTransition,
  Tabs,
  TabsList,
  TabsTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  EmptyState,
  ToggleSearch,
} from "@vvedantb/ui";
import { NewProjectModal } from "@/lib/components/projects/NewProjectModal";
import {
  IconLayoutKanban,
  IconPlus,
  IconFilter,
  IconTimeline,
  IconList,
  IconSettings,
  IconSortDescending,
  IconX,
} from "@tabler/icons-react";
import { projectStageConfig } from "@/lib/components/projects/ProjectPhaseBadge";
import {
  PROJECT_SORT_FIELDS,
  PROJECT_SORT_FIELD_LABELS,
  clearedProjectFilter,
  clearedProjectFilters,
  searchAndSortProjects,
  projectFilterChips,
  toggleHiddenProjectPhase,
  type ProjectFilterKey,
  perRepoQueryCache,
} from "@eva/shared";
import type { ProjectStage } from "@eva/shared/projectStatus";
import {
  PROJECT_STAGES,
  type ProjectListStatus,
} from "@eva/shared/projectView";
import { ProjectsTimeline } from "@/lib/components/projects/ProjectsTimeline";
import { ProjectsListView } from "@/lib/components/projects/ProjectsListView";
import { ProjectsKanbanView } from "./_components/ProjectsKanbanView";
import { ProjectArchiveDialog } from "./_components/ProjectArchiveDialog";
import { ProjectsSelectButton } from "./_components/ProjectsSelectButton";
import { ProjectsBulkBar } from "./_components/ProjectsBulkBar";
import { useListSelection } from "@/lib/components/quick-tasks/useListSelection";
import { useProjectArchive } from "./_components/useProjectArchive";
import { ActiveFiltersBar } from "@/lib/components/ActiveFiltersBar";
import { useProjectFilters, type ProjectView } from "./_utils";

const VIEW_OPTIONS: {
  key: ProjectView;
  icon: typeof IconLayoutKanban;
  label: string;
}[] = [
  { key: "kanban", icon: IconLayoutKanban, label: "Kanban view" },
  { key: "timeline", icon: IconTimeline, label: "Timeline view" },
  { key: "list", icon: IconList, label: "List view" },
];

const PROJECT_VIEW_ORDER = VIEW_OPTIONS.map((opt) => opt.key);

const PROJECT_VIEW_PANEL_CLASS: Record<ProjectView, string> = {
  kanban: "flex min-h-0 min-w-0 flex-1 flex-col",
  timeline: "flex flex-1 min-h-0 min-w-0",
  list: "flex flex-1 min-h-0",
};

function isProjectView(value: string): value is ProjectView {
  return VIEW_OPTIONS.some((opt) => opt.key === value);
}

type RepoId = Id<"githubRepos">;
type ProjectRow = FunctionReturnType<typeof api.projects.list>[number];
type ProjectStatusRow = FunctionReturnType<
  typeof api.projects.listStatusesForRepo
>[number];

const projectListQueries = perRepoQueryCache<typeof api.projects.list, RepoId>();
const projectStatusQueries = perRepoQueryCache<
  typeof api.projects.listStatusesForRepo,
  RepoId
>();

/** Every app's rows joined, or undefined until each app has loaded. */
function joinPerApp<T>(
  repoIds: readonly RepoId[] | undefined,
  results: Record<string, T[] | Error | undefined>,
): T[] | undefined {
  if (repoIds === undefined) return undefined;
  const lists = repoIds.map((repoId) => results[repoId]);
  if (lists.some((list) => list === undefined)) return undefined;
  return lists.flatMap((list) =>
    list === undefined || list instanceof Error ? [] : list,
  );
}

/**
 * Projects for one app or every app, opened from the rail. Each app's
 * projects and statuses load with the per-app queries and join into one
 * list, so search, sort, counts and select-all work across apps. On "All
 * apps" each card shows its app.
 */
export function ProjectsClient() {
  const repos = useQuery(api.githubRepos.list, {});
  const appFilter = useAppFilter(repos);
  const repoIds = appFilter.apps?.map((app) => app._id);
  const projects = joinPerApp<ProjectRow>(
    repoIds,
    useQueries(
      projectListQueries(api.projects.list, "projects", repoIds ?? []),
    ),
  );
  const statusRows = joinPerApp<ProjectStatusRow>(
    repoIds,
    useQueries(
      projectStatusQueries(
        api.projects.listStatusesForRepo,
        "project-statuses",
        repoIds ?? [],
      ),
    ),
  );
  const statuses =
    statusRows === undefined
      ? undefined
      : new Map<string, ProjectListStatus>(
          statusRows.map((row) => [String(row.projectId), row]),
        );
  const appById = new Map<string, RepoWithLogo>(
    (repos ?? []).map((repo) => [repo._id, repo]),
  );
  const placement: ProjectPlacement = {
    hrefFor: (project) => {
      const app = appById.get(project.repoId);
      if (!app) return "/projects";
      const segment = entityPathSegment(project);
      const base = `${repoHref(app.owner, app.name, app.rootDirectory)}/projects`;
      return segment ? `${base}/${segment}` : base;
    },
    appFor:
      appFilter.selected === undefined && (repos?.length ?? 0) > 1
        ? (project) => appById.get(project.repoId)
        : undefined,
    scrollKey: `projects/${appFilter.value}`,
  };
  const stageOf = (projectId: string): ProjectStage =>
    statuses?.get(projectId)?.stage ?? "todo";
  const [isCreating, setIsCreating] = useState(false);
  const [newProjectAppId, setNewProjectAppId] = useState<string | null>(null);
  const [newProjectDraft, setNewProjectDraft] = useState("");
  const newProjectApp =
    repos?.find((repo) => repo._id === newProjectAppId) ??
    appFilter.selected ??
    repos?.[0];
  const [
    {
      q,
      view: savedView,
      hiddenPhases,
      sortField,
      sortDir,
      timelineRange,
      timelineZoom,
    },
    setParams,
  ] = useProjectFilters();
  const view = savedView;
  const searchQuery = q;
  const hiddenPhaseSet = new Set<ProjectStage>(hiddenPhases);
  const visiblePhases = new Set<ProjectStage>(
    PROJECT_STAGES.filter((c) => !hiddenPhaseSet.has(c)),
  );
  const selection = useListSelection(
    (projects ?? []).map((project) => project._id),
  );
  const exitSelectMode = () => {
    selection.exit();
  };
  const projectArchive = useProjectArchive(
    (id) => projects?.find((project) => project._id === id)?.repoId,
    exitSelectMode,
  );
  const hasProjects = projects !== undefined && projects.length > 0;

  const filteredSorted = searchAndSortProjects(
    (projects ?? []).filter(
      (project) => !hiddenPhaseSet.has(stageOf(project._id)),
    ),
    { q: searchQuery, sortField, sortDir },
  );

  const projectsByPhaseInitial: Record<ProjectStage, typeof filteredSorted> = {
    todo: [],
    in_progress: [],
    done: [],
  };
  const projectsByPhase = PROJECT_STAGES.reduce((acc, stage) => {
    acc[stage] = filteredSorted.filter((p) => stageOf(p._id) === stage);
    return acc;
  }, projectsByPhaseInitial);

  const handlePhaseToggle = (stage: ProjectStage) => {
    setParams({
      hiddenPhases: toggleHiddenProjectPhase(
        hiddenPhases,
        stage,
        PROJECT_STAGES,
      ),
    });
  };

  const hasActiveFilters =
    hiddenPhases.length > 0 || sortField !== "created" || sortDir !== "desc";

  const clearAllFilters = () => {
    setParams(clearedProjectFilters());
  };

  const activeFilterLabels = projectFilterChips(
    { q, hiddenPhases, sortField, sortDir },
    PROJECT_STAGES,
  );

  const clearFilter = (key: ProjectFilterKey) => {
    setParams(clearedProjectFilter(key));
  };

  const toolbarContent = (
    <div className="flex max-sm:flex-wrap items-center max-sm:justify-end gap-1.5 sm:gap-2">
      <AppFilter
        value={appFilter.value}
        onChange={appFilter.setValue}
        repos={repos ?? []}
      />
      <ToggleSearch
        value={searchQuery}
        onChange={(v) => setParams({ q: v ?? "" })}
        placeholder="Search projects..."
        visible={hasProjects}
        variant="large"
      />
      {hasProjects && (
        <Tabs
          value={view}
          onValueChange={(value) => {
            if (isProjectView(value)) setParams({ view: value });
          }}
        >
          <TabsList variant="segmented" className="h-8 max-sm:h-10">
            {VIEW_OPTIONS.map((opt) => (
              <Tooltip key={opt.key}>
                <TooltipTrigger asChild>
                  <TabsTrigger
                    value={opt.key}
                    aria-label={opt.label}
                    className="px-2.5 py-1 max-sm:px-3"
                  >
                    <opt.icon size={16} aria-hidden />
                  </TabsTrigger>
                </TooltipTrigger>
                <TooltipContent>{opt.label}</TooltipContent>
              </Tooltip>
            ))}
          </TabsList>
        </Tabs>
      )}
      <ProjectsSelectButton
        visible={
          hasProjects && view !== "timeline" && !selection.isSelecting
        }
        onClick={selection.enter}
      />
      {hasProjects && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="sm"
              variant="secondary"
              aria-label="View options"
              className="motion-press hover:scale-[1.01] active:scale-[0.96]"
            >
              <IconSettings size={16} aria-hidden />
              <span className="hidden sm:inline">Options</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <IconSortDescending size={16} className="mr-2" />
                Sort: {PROJECT_SORT_FIELD_LABELS[sortField]}{" "}
                {sortDir === "asc" ? "↑" : "↓"}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup
                  value={sortField}
                  onValueChange={(v) => {
                    if (v === "created" || v === "title" || v === "priority") {
                      setParams({ sortField: v });
                    }
                  }}
                >
                  {PROJECT_SORT_FIELDS.map((f) => (
                    <DropdownMenuRadioItem key={f} value={f}>
                      {PROJECT_SORT_FIELD_LABELS[f]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuRadioGroup
                  value={sortDir}
                  onValueChange={(v) => {
                    if (v === "asc" || v === "desc") {
                      setParams({ sortDir: v });
                    }
                  }}
                >
                  <DropdownMenuRadioItem value="desc">
                    Descending ↓
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="asc">
                    Ascending ↑
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <IconFilter size={16} className="mr-2" />
                {visiblePhases.size === PROJECT_STAGES.length
                  ? "All Phases"
                  : `${visiblePhases.size} Phases`}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {PROJECT_STAGES.map((p) => {
                  const cfg = projectStageConfig[p];
                  return (
                    <DropdownMenuCheckboxItem
                      key={p}
                      checked={visiblePhases.has(p)}
                      onCheckedChange={() => handlePhaseToggle(p)}
                      onSelect={(e) => e.preventDefault()}
                    >
                      <cfg.icon size={16} className={cfg.text + " mr-2"} />
                      <span className={cfg.text}>{cfg.label}</span>
                    </DropdownMenuCheckboxItem>
                  );
                })}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            {hasActiveFilters && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={clearAllFilters}>
                  <IconX size={16} className="mr-2" />
                  Clear all filters
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Button
        size="sm"
        aria-label="New project"
        className="motion-press hover:scale-[1.01] active:scale-[0.96]"
        onClick={() => setIsCreating(true)}
      >
        <IconPlus size={16} aria-hidden />
        <span className="hidden sm:inline">New Project</span>
      </Button>
    </div>
  );

  return (
    <>
      <PageWrapper
        title="Projects"
        fillHeight
        childPadding={false}
        headerRight={toolbarContent}
      >
        <div className="relative flex min-w-0 flex-1 min-h-0 flex-col overflow-hidden p-3 pt-0">
          {activeFilterLabels.length > 0 && (
            <ActiveFiltersBar
              filters={activeFilterLabels}
              onClearFilter={clearFilter}
              onClearAll={clearAllFilters}
            />
          )}
          {projects === undefined || statuses === undefined ? (
            <CenteredSpinner label="Loading projects" />
          ) : projects.length === 0 ? (
            <div className="flex min-h-0 flex-1 items-center justify-center">
              <EmptyState.Root>
                <EmptyState.Icon icon={IconLayoutKanban} size={24} />
                <EmptyState.Title>No projects yet</EmptyState.Title>
                <EmptyState.Description>
                  Create a project to describe a feature and let AI help you
                  break it down into tasks
                </EmptyState.Description>
                <EmptyState.Actions>
                  <Button
                    size="sm"
                    onClick={() => setIsCreating(true)}
                    className="mt-6"
                  >
                    <IconPlus size={16} />
                    Create Project
                  </Button>
                </EmptyState.Actions>
              </EmptyState.Root>
            </div>
          ) : filteredSorted.length === 0 ? (
            <div className="flex min-h-0 flex-1 items-center justify-center">
              <EmptyState.Root enter={false}>
                <EmptyState.Icon icon={IconLayoutKanban} size={24} />
                <EmptyState.Title>No matching projects</EmptyState.Title>
                <EmptyState.Description>
                  Try clearing filters to see all projects.
                </EmptyState.Description>
                <EmptyState.Actions>
                  <Button size="sm" onClick={clearAllFilters} className="mt-6">
                    <IconPlus size={16} />
                    Clear filters
                  </Button>
                </EmptyState.Actions>
              </EmptyState.Root>
            </div>
          ) : (
            <TabsTransition
              value={view}
              order={PROJECT_VIEW_ORDER}
              className="flex min-h-0 min-w-0 flex-1"
              panelClassName={PROJECT_VIEW_PANEL_CLASS[view]}
            >
              {view === "kanban" ? (
                <div className="flex h-full min-h-0 min-w-0 flex-1 items-stretch gap-2 overflow-x-auto overflow-y-hidden scrollbar scroll-fade-x snap-x snap-mandatory sm:gap-3 sm:snap-none">
                  <ProjectsKanbanView
                    projectsByPhase={projectsByPhase}
                    visiblePhases={visiblePhases}
                    statuses={statuses}
                    placement={placement}
                    onArchive={projectArchive.requestSingle}
                    isSelecting={selection.isSelecting}
                    selectedIds={selection.selectedIds}
                    onToggleSelect={selection.toggle}
                  />
                </div>
              ) : view === "timeline" ? (
                <ProjectsTimeline
                  projects={filteredSorted}
                  stageOf={stageOf}
                  statuses={statuses}
                  hrefFor={placement.hrefFor}
                  range={timelineRange}
                  zoom={timelineZoom}
                  onRangeChange={(r) => setParams({ timelineRange: r })}
                  onZoomChange={(z) => setParams({ timelineZoom: z })}
                />
              ) : (
                <ProjectsListView
                  projectsByPhase={projectsByPhase}
                  visiblePhases={visiblePhases}
                  statuses={statuses}
                  placement={placement}
                  onArchive={projectArchive.requestSingle}
                  isSelecting={selection.isSelecting}
                  selectedIds={selection.selectedIds}
                  onToggleSelect={selection.toggle}
                />
              )}
            </TabsTransition>
          )}
          {hasProjects && (
            <ProjectsBulkBar
              isSelecting={selection.isSelecting}
              selectedCount={selection.selectedIds.size}
              totalCount={filteredSorted.length}
              onExitSelect={exitSelectMode}
              onSelectAll={() =>
                selection.selectAll(filteredSorted.map((p) => p._id))
              }
              onClearSelection={selection.clear}
              onArchive={() =>
                projectArchive.requestBulk([...selection.selectedIds])
              }
            />
          )}
        </div>
      </PageWrapper>
      {isCreating && newProjectApp ? (
        <AppRepoScope
          key={newProjectApp._id}
          owner={newProjectApp.owner}
          repoParam={encodeRepoParam(
            newProjectApp.name,
            newProjectApp.rootDirectory,
          )}
        >
          <NewProjectModal
            isOpen
            onClose={() => {
              setIsCreating(false);
              setNewProjectDraft("");
            }}
            initialPrompt={newProjectDraft}
            onPromptChange={setNewProjectDraft}
            appPicker={
              (repos?.length ?? 0) > 1 ? (
                <AppFilter
                  allowAll={false}
                  value={newProjectApp._id}
                  onChange={setNewProjectAppId}
                  repos={repos ?? []}
                  className="h-7"
                />
              ) : undefined
            }
          />
        </AppRepoScope>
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
