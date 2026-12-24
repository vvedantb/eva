import { useState } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import type { FunctionReturnType } from "convex/server";
import { api } from "@eva/backend";
import { PageWrapper } from "@/lib/components/PageWrapper";
import { AppFilter } from "@/lib/components/AppFilter";
import { useAppFilter } from "@/lib/hooks/useAppFilter";
import { usePerAppRows } from "@eva/shared/appFilter";
import { entityPathSegment } from "@/lib/numId";
import { repoHref } from "@/lib/utils/repoUrl";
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
  EmptyState,
  ToggleSearch,
  cn,
} from "@vvedantb/ui";
import { NewProjectDialog } from "@/lib/components/projects/NewProjectDialog";
import {
  IconLayoutKanban,
  IconPlus,
  IconFilter,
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
} from "@eva/shared";
import type { ProjectStage } from "@eva/shared/projectStatus";
import {
  PROJECT_STAGES,
  type ProjectListStatus,
} from "@eva/shared/projectView";
import { isSomeoneElsesOffBoard } from "@eva/shared/sessionBoard";
import { ProjectsTimeline } from "@/lib/components/projects/ProjectsTimeline";
import { ActiveFiltersBar } from "@/lib/components/ActiveFiltersBar";
import { useProjectFilters } from "./_utils";

type ProjectRow = FunctionReturnType<typeof api.projects.list>[number];
type ProjectStatusRow = FunctionReturnType<
  typeof api.projects.listStatusesForRepo
>[number];

/** Every app's projects on a timeline. */
export function ProjectsTimelineClient() {
  const repos = useQuery(api.githubRepos.list, {});
  const appFilter = useAppFilter(repos);
  const repoIds = appFilter.apps?.map((app) => app._id);
  const viewerId = useQuery(api.auth.me, {});
  const loadedProjects = usePerAppRows<ProjectRow>(
    api.projects.list,
    "projects",
    repoIds,
  );
  const projects =
    viewerId === undefined
      ? undefined
      : loadedProjects?.filter(
          (project) => !isSomeoneElsesOffBoard(project, viewerId ?? undefined),
        );
  const statusRows = usePerAppRows<ProjectStatusRow>(
    api.projects.listStatusesForRepo,
    "project-statuses",
    repoIds,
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
  const hrefFor = (project: ProjectRow) => {
    const app = appById.get(project.repoId);
    if (!app) return "/projects";
    const segment = entityPathSegment(project);
    const base = `${repoHref(app.owner, app.name, app.rootDirectory)}/projects`;
    return segment ? `${base}/${segment}` : base;
  };
  const stageOf = (projectId: string): ProjectStage =>
    statuses?.get(projectId)?.stage ?? "todo";
  const [isCreating, setIsCreating] = useState(false);
  const [
    {
      q,
      hiddenPhases,
      sortField,
      sortDir,
      timelineRange,
      timelineZoom,
    },
    setParams,
  ] = useProjectFilters();
  const searchQuery = q;
  const hiddenPhaseSet = new Set<ProjectStage>(hiddenPhases);
  const visiblePhases = new Set<ProjectStage>(
    PROJECT_STAGES.filter((c) => !hiddenPhaseSet.has(c)),
  );
  const hasProjects = projects !== undefined && projects.length > 0;

  const filteredSorted = searchAndSortProjects(
    (projects ?? []).filter(
      (project) => !hiddenPhaseSet.has(stageOf(project._id)),
    ),
    { q: searchQuery, sortField, sortDir },
  );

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
    <div
      className={cn(
        "flex max-sm:flex-wrap items-center max-sm:justify-end gap-1.5 sm:gap-2",
        projects === undefined && "invisible",
      )}
    >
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
    </div>
  );

  return (
    <>
      <PageWrapper
        title="Timeline"
        fillHeight
        layout="flush"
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
            <div className="flex min-h-0 min-w-0 flex-1">
              <ProjectsTimeline
                projects={filteredSorted}
                stageOf={stageOf}
                statuses={statuses}
                hrefFor={hrefFor}
                range={timelineRange}
                zoom={timelineZoom}
                onRangeChange={(r) => setParams({ timelineRange: r })}
                onZoomChange={(z) => setParams({ timelineZoom: z })}
              />
            </div>
          )}
        </div>
      </PageWrapper>
      {isCreating ? (
        <NewProjectDialog onClose={() => setIsCreating(false)} />
      ) : null}
    </>
  );
}
