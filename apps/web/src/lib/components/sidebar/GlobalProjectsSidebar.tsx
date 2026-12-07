import { useState, type ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { Link } from "@tanstack/react-router";
import type { FunctionReturnType } from "convex/server";
import { api } from "@eva/backend";
import { usePerAppRows } from "@eva/shared/appFilter";
import {
  PROJECT_STAGE_LABELS,
  PROJECT_STAGES,
  projectListLeadingMark,
  projectListPill,
  sortProjectAppsForList,
  sortProjectsForList,
  type ProjectListGrouping,
} from "@eva/shared/projectView";
import type { ProjectStage } from "@eva/shared/projectStatus";
import { useLocalStorage } from "usehooks-ts";
import {
  CenteredSpinner,
  ListEnter,
  LoadingState,
  Spinner,
  UnreadDot,
  cn,
} from "@vvedantb/ui";
import { IconPlus } from "@tabler/icons-react";
import { AppLogo } from "@/lib/components/AppLogo";
import { AwaitingAnswerMark } from "@/lib/components/ui/AwaitingAnswerMark";
import { NewProjectModal } from "@/lib/components/projects/NewProjectModal";
import {
  projectStageConfig,
  projectTaskDisplayStatusConfig,
} from "@/lib/components/projects/ProjectPhaseBadge";
import { RailViewTabs } from "@/lib/components/sidebar/_components/RailViewTabs";
import {
  RepoSectionGroup,
  RepoSectionGroupAction,
  useRepoGroupPreview,
} from "@/lib/components/sidebar/_components/RepoSectionGroup";
import { repoSubPathMatches } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { SESSIONS_LEADING_SLOT } from "@/lib/components/sidebar/_utils/sessionsSidebarLayout";
import {
  SharedLayoutNav,
  SharedLayoutNavSurface,
  sidebarNavLinkClass,
} from "@/lib/components/sidebar/SharedLayoutNav";
import { useProjectsGrouping } from "@/lib/components/sidebar/useProjectsGrouping";
import { useProjectsSidebarSort } from "@/lib/components/sidebar/useProjectsSidebarSort";
import { useSidebarAppGroupOpen } from "@/lib/components/sidebar/useSidebarAppGroupOpen";
import { AppRepoScope } from "@/lib/contexts/RepoContext";
import { entityPathSegment } from "@/lib/numId";
import { repoHref } from "@/lib/utils/repoUrl";
import { repoDisplayLabel, type RepoWithLogo } from "@/lib/utils/repoGrouping";

type ProjectRow = FunctionReturnType<typeof api.projects.list>[number];
type ProjectStatusRow = FunctionReturnType<
  typeof api.projects.listStatusesForRepo
>[number];

interface SidebarNavProps {
  pathname: string;
  onNavigate?: () => void;
}

/**
 * Cross-app Projects list for the rail: List | Board, then the projects as
 * collapsible groups of flat rows, one per app or one per stage (the options
 * menu's Group by, sorted by its Sort apps and Sort projects), then the
 * Finished group.
 */
export function GlobalProjectsSidebar({
  pathname,
  onNavigate,
}: SidebarNavProps) {
  const repos = useQuery(api.githubRepos.list, {});
  const { isGroupOpen, setGroupOpen } = useSidebarAppGroupOpen(pathname, {
    storageKey: "eva:projects-app-groups-open:v1",
    sectionSegment: "/projects",
    repos,
  });
  const [finishedOpen, setFinishedOpen] = useState(false);
  const [grouping] = useProjectsGrouping();

  return (
    <div className="flex-1 px-0 pb-1">
      <div className="pb-2 pt-1">
        <RailViewTabs
          section="projects"
          pathname={pathname}
          onNavigate={onNavigate}
        />
      </div>
      {repos === undefined ? (
        <CenteredSpinner label="Loading projects" className="min-h-48" />
      ) : repos.length === 0 ? (
        <div className="px-3 py-8 text-center">
          <p className="text-sm font-medium text-foreground">No apps yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Connect a codebase from Home.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {grouping === "stage" ? (
            <ProjectsStageGroups
              repos={repos}
              pathname={pathname}
              onNavigate={onNavigate}
            />
          ) : (
            <ProjectsAppGroups
              repos={repos}
              pathname={pathname}
              onNavigate={onNavigate}
              isGroupOpen={isGroupOpen}
              setGroupOpen={setGroupOpen}
            />
          )}
          <RepoSectionGroup
            repos={[]}
            label="Finished"
            open={finishedOpen}
            onOpenChange={setFinishedOpen}
          >
            <FinishedProjects
              repos={repos}
              pathname={pathname}
              onNavigate={onNavigate}
            />
          </RepoSectionGroup>
        </div>
      )}
    </div>
  );
}

function useSidebarProjectRows(repos: RepoWithLogo[]) {
  const ids = repos.map((repo) => repo._id);
  const projects = usePerAppRows<ProjectRow>(api.projects.list, "projects", ids);
  const statusRows = usePerAppRows<ProjectStatusRow>(
    api.projects.listStatusesForRepo,
    "project-statuses",
    ids,
  );
  const [sort] = useProjectsSidebarSort();
  const statusById = new Map<string, ProjectStatusRow>(
    (statusRows ?? []).map((row) => [row.projectId, row]),
  );
  return {
    projects:
      projects === undefined
        ? undefined
        : sortProjectsForList(projects, sort.projectSortOrder),
    statusById,
    sort,
  };
}

function ProjectsAppGroups({
  repos,
  pathname,
  onNavigate,
  isGroupOpen,
  setGroupOpen,
}: SidebarNavProps & {
  repos: RepoWithLogo[];
  isGroupOpen: (repo: RepoWithLogo) => boolean;
  setGroupOpen: (repoId: string, open: boolean) => void;
}) {
  const { projects, statusById, sort } = useSidebarProjectRows(repos);
  return sortProjectAppsForList(repos, projects ?? [], sort.appSortOrder).map(
    (repo) => (
      <ProjectsRepoGroup
        key={repo._id}
        repo={repo}
        projects={projects?.filter((project) => project.repoId === repo._id)}
        statusById={statusById}
        pathname={pathname}
        onNavigate={onNavigate}
        open={isGroupOpen(repo)}
        onOpenChange={(open) => setGroupOpen(repo._id, open)}
      />
    ),
  );
}

function ProjectsRepoGroup({
  repo,
  projects,
  statusById,
  pathname,
  onNavigate,
  open,
  onOpenChange,
}: SidebarNavProps & {
  repo: RepoWithLogo;
  projects: ProjectRow[] | undefined;
  statusById: ReadonlyMap<string, ProjectStatusRow>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [isCreating, setIsCreating] = useState(false);
  const label = repoDisplayLabel(repo);
  return (
    <RepoSectionGroup
      repos={[repo]}
      label={label}
      open={open}
      onOpenChange={onOpenChange}
      action={
        <RepoSectionGroupAction
          label={`New project in ${label}`}
          icon={IconPlus}
          onClick={() => setIsCreating(true)}
        />
      }
      dialogs={
        isCreating ? (
          <AppRepoScope app={repo}>
            <NewProjectModal isOpen onClose={() => setIsCreating(false)} />
          </AppRepoScope>
        ) : null
      }
    >
      <RepoProjects
        repo={repo}
        projects={projects}
        statusById={statusById}
        pathname={pathname}
        onNavigate={onNavigate}
      />
    </RepoSectionGroup>
  );
}

function RepoProjects({
  repo,
  projects,
  statusById,
  pathname,
  onNavigate,
}: SidebarNavProps & {
  repo: RepoWithLogo;
  projects: ProjectRow[] | undefined;
  statusById: ReadonlyMap<string, ProjectStatusRow>;
}) {
  const rows = projects ?? [];
  const selectedId =
    rows.find((project) => isProjectSelected(repo, project, pathname))?._id ??
    null;
  const { visible, showMore } = useRepoGroupPreview(rows, selectedId);

  if (projects === undefined) {
    return (
      <div className="flex items-center justify-center py-3">
        <Spinner size="sm" />
      </div>
    );
  }
  if (projects.length === 0) {
    return (
      <p className="px-2.5 py-3 text-center text-xs font-medium text-foreground">
        No projects yet
      </p>
    );
  }
  return (
    <SharedLayoutNav
      layoutId={`projects-nav-${repo._id}`}
      className="space-y-1"
    >
      {visible.map((project, index) => {
        const status = statusById.get(project._id);
        return (
          <ListEnter key={project._id} index={index} fast>
            <SidebarProjectRow
              project={project}
              repo={repo}
              pathname={pathname}
              onNavigate={onNavigate}
              leading={
                <ProjectLeading
                  mark={projectListLeadingMark(project, status)}
                  fallback={null}
                />
              }
              pill={<ProjectRowPill status={status} grouping="app" />}
            />
          </ListEnter>
        );
      })}
      {showMore}
    </SharedLayoutNav>
  );
}

function ProjectsStageGroups({
  repos,
  pathname,
  onNavigate,
}: SidebarNavProps & { repos: RepoWithLogo[] }) {
  const { projects, statusById } = useSidebarProjectRows(repos);
  const [closed, setClosed] = useLocalStorage<ProjectStage[]>(
    "eva:projects-stage-groups-closed:v1",
    [],
  );
  if (projects === undefined) {
    return (
      <div className="flex items-center justify-center py-3">
        <Spinner size="sm" />
      </div>
    );
  }
  const repoById = new Map(repos.map((repo) => [repo._id, repo]));
  const rows = projects.flatMap((project) => {
    const repo = repoById.get(project.repoId);
    return repo ? [{ project, repo }] : [];
  });
  return PROJECT_STAGES.map((stage) => {
    const stageRows = rows.filter(
      ({ project }) =>
        (statusById.get(project._id)?.stage ?? "todo") === stage,
    );
    return (
      <RepoSectionGroup
        key={stage}
        repos={[]}
        label={PROJECT_STAGE_LABELS[stage]}
        open={!closed.includes(stage)}
        onOpenChange={(open) =>
          setClosed((prev) =>
            open ? prev.filter((s) => s !== stage) : [...prev, stage],
          )
        }
      >
        {stageRows.length === 0 ? (
          <p className="px-2.5 py-3 text-center text-xs font-medium text-foreground">
            No projects
          </p>
        ) : (
          <SharedLayoutNav
            layoutId={`projects-nav-${stage}`}
            className="space-y-1"
          >
            {stageRows.map(({ project, repo }, index) => {
              const status = statusById.get(project._id);
              return (
                <ListEnter key={project._id} index={index} fast>
                  <SidebarProjectRow
                    project={project}
                    repo={repo}
                    pathname={pathname}
                    onNavigate={onNavigate}
                    leading={
                      <ProjectLeading
                        mark={projectListLeadingMark(project, status)}
                        fallback={<AppLeading repo={repo} />}
                      />
                    }
                    pill={<ProjectRowPill status={status} grouping="stage" />}
                  />
                </ListEnter>
              );
            })}
          </SharedLayoutNav>
        )}
      </RepoSectionGroup>
    );
  });
}

function FinishedProjects({
  repos,
  pathname,
  onNavigate,
}: SidebarNavProps & { repos: RepoWithLogo[] }) {
  const archived = usePerAppRows<ProjectRow>(
    api.projects.listArchived,
    "archived-projects",
    repos.map((repo) => repo._id),
  );
  if (archived === undefined) {
    return (
      <div className="flex items-center justify-center py-3">
        <Spinner size="sm" />
      </div>
    );
  }
  const repoById = new Map(repos.map((repo) => [repo._id, repo]));
  const rows = archived
    .flatMap((project) => {
      const repo = repoById.get(project.repoId);
      return repo ? [{ project, repo }] : [];
    })
    .sort((a, b) => (b.project.archivedAt ?? 0) - (a.project.archivedAt ?? 0));
  if (rows.length === 0) {
    return (
      <p className="px-2.5 py-3 text-center text-xs font-medium text-foreground">
        No finished projects
      </p>
    );
  }
  return (
    <SharedLayoutNav layoutId="projects-nav-finished" className="space-y-1">
      {rows.map(({ project, repo }, index) => (
        <ListEnter key={project._id} index={index} fast>
          <SidebarProjectRow
            project={project}
            repo={repo}
            pathname={pathname}
            onNavigate={onNavigate}
            leading={<AppLeading repo={repo} />}
            pill={null}
          />
        </ListEnter>
      ))}
    </SharedLayoutNav>
  );
}

function projectHref(repo: RepoWithLogo, project: ProjectRow): string | null {
  const segment = entityPathSegment(project);
  return segment
    ? `${repoHref(repo.owner, repo.name, repo.rootDirectory)}/projects/${segment}`
    : null;
}

function isProjectSelected(
  repo: RepoWithLogo,
  project: ProjectRow,
  pathname: string,
): boolean {
  const segment = entityPathSegment(project);
  return (
    segment !== null &&
    repoSubPathMatches(repo, pathname, `/projects/${segment}`)
  );
}

function SidebarProjectRow({
  project,
  repo,
  pathname,
  onNavigate,
  leading,
  pill,
}: SidebarNavProps & {
  project: ProjectRow;
  repo: RepoWithLogo;
  leading: ReactNode;
  pill: ReactNode;
}) {
  const href = projectHref(repo, project);
  if (href === null) return null;
  const isSelected = isProjectSelected(repo, project, pathname);
  return (
    <SharedLayoutNavSurface
      itemId={project._id}
      isActive={isSelected}
      className="group"
    >
      <Link
        to={href}
        onClick={onNavigate}
        className={sidebarNavLinkClass(isSelected)}
      >
        {leading}
        <span className="min-w-0 flex-1 truncate">{project.title}</span>
        <UnreadDot show={project.hasUnread} />
        {pill}
      </Link>
    </SharedLayoutNavSurface>
  );
}

function ProjectRowPill({
  status,
  grouping,
}: {
  status: ProjectStatusRow | undefined;
  grouping: ProjectListGrouping;
}) {
  const pill =
    status === undefined ? undefined : projectListPill(status, grouping);
  if (status === undefined || pill === undefined) return null;
  const style = pill.needsYou
    ? projectTaskDisplayStatusConfig.blocked
    : projectStageConfig[status.stage];
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-1.5 py-0.5 text-2xs font-medium tabular-nums",
        style.bg,
        style.text,
      )}
    >
      {pill.label}
    </span>
  );
}

function ProjectLeading({
  mark,
  fallback,
}: {
  mark: ReturnType<typeof projectListLeadingMark>;
  fallback: ReactNode;
}) {
  if (mark === "awaiting_answer") {
    return (
      <span className={SESSIONS_LEADING_SLOT} title="Waiting for your answer">
        <AwaitingAnswerMark />
      </span>
    );
  }
  if (mark === "running") {
    return (
      <span className={SESSIONS_LEADING_SLOT} title="Working">
        <LoadingState label="Working" variant="Drive" size="sm" iconOnly />
      </span>
    );
  }
  return fallback ?? <span className={SESSIONS_LEADING_SLOT} />;
}

function AppLeading({ repo }: { repo: RepoWithLogo }) {
  return (
    <span className={SESSIONS_LEADING_SLOT} title={repoDisplayLabel(repo)}>
      <AppLogo repo={repo} size={14} />
    </span>
  );
}
