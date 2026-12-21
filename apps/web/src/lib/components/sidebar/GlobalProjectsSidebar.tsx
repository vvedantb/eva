import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useState, type ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { Link } from "@tanstack/react-router";
import type { FunctionReturnType } from "convex/server";
import { api } from "@eva/backend";
import { sectionRows } from "@eva/shared";
import { usePerAppRows } from "@eva/shared/appFilter";
import {
  filterProjectsOwnedBy,
  PROJECT_LIST_STAGES,
  PROJECT_STAGE_LABELS,
  projectActivityAt,
  projectListLeadingMark,
  projectListSection,
  projectListStage,
  sortProjectAppsForList,
  sortProjectsForList,
} from "@eva/shared/projectView";
import type { ProjectStage } from "@eva/shared/projectStatus";
import { useLocalStorage } from "usehooks-ts";
import {
  CenteredSpinner,
  cn,
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
  ListEnter,
  Spinner,
  UnreadDot,
} from "@vvedantb/ui";
import { IconPlus } from "@tabler/icons-react";
import { AppLogo } from "@/lib/components/AppLogo";
import { ProjectStageBadge } from "@/lib/components/projects/ProjectPhaseBadge";
import { ProjectStageCounts } from "@/lib/components/projects/ProjectStageCounts";
import { NewProjectModal } from "@/lib/components/projects/NewProjectModal";
import { ProjectRenameDialog } from "@/lib/components/projects/ProjectRenameDialog";
import { ProjectCardMenuItems } from "@/lib/components/projects/_components/ProjectCardMenuItems";
import { useProjectMenu } from "@/lib/components/projects/_components/useProjectMenu";
import { ProjectArchiveDialog } from "@/routes/_repo/$owner/$repo/projects/_components/ProjectArchiveDialog";
import { useProjectArchive } from "@/routes/_repo/$owner/$repo/projects/_components/useProjectArchive";
import {
  SANDBOX_STATUS_STYLES,
  projectSandboxDisplayStatus,
  showsSandboxStatusDot,
} from "@/lib/components/sandbox/sandboxStatusStyles";
import { SessionStatusLeading } from "@/lib/components/sidebar/SidebarSessionItem";
import {
  SessionFolderAuthor,
  SidebarListHoverCard,
} from "@/lib/components/sidebar/SidebarListHoverCard";
import { SidebarRowTime } from "@/lib/components/sidebar/_components/SidebarRowTime";
import {
  RepoSectionGroup,
  RepoSectionGroupAction,
  useRepoGroupPreview,
} from "@/lib/components/sidebar/_components/RepoSectionGroup";
import { repoSubPathMatches } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { SESSIONS_LEADING_SLOT } from "@/lib/components/sidebar/_utils/sessionsSidebarLayout";
import { SidebarSectionLabel } from "@/lib/components/sidebar/_components/SidebarSectionLabel";
import { useOpenChatUnread } from "@/lib/components/sidebar/_utils/useOpenChatUnread";
import {
  SharedLayoutNav,
  SharedLayoutNavSurface,
  sidebarNavLinkClass,
} from "@/lib/components/sidebar/SharedLayoutNav";
import { useProjectsGrouping } from "@/lib/components/sidebar/useProjectsGrouping";
import { useProjectsSidebarLayout } from "@/lib/components/sidebar/useProjectsSidebarLayout";
import { useProjectsSidebarSettings } from "@/lib/components/sidebar/useProjectsSidebarSettings";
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
 * Cross-app Projects list for the rail: Board and Timeline rows, then the
 * projects in status sections (Needs you, Unread, Working, Awake, Asleep), or as
 * collapsible groups, one per app or one per stage (the options menu's Group by, sorted by its Sort
 * apps and Sort projects). Only the
 * person's own projects unless "Show all projects" is on. Only To Do
 * and In Progress projects (`PROJECT_LIST_STAGES`): Done ones stay on the
 * Board and the projects page.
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
  const [grouping] = useProjectsGrouping();

  return (
    <div className="flex-1 px-0 pb-1">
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
          {grouping === "status" ? (
            <ProjectsStatusList
              repos={repos}
              pathname={pathname}
              onNavigate={onNavigate}
            />
          ) : grouping === "stage" ? (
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
        </div>
      )}
    </div>
  );
}

function useSidebarProjectRows(repos: RepoWithLogo[]) {
  const ids = repos.map((repo) => repo._id);
  const allProjects = usePerAppRows<ProjectRow>(
    api.projects.list,
    "projects",
    ids,
  );
  const statusRows = usePerAppRows<ProjectStatusRow>(
    api.projects.listStatusesForRepo,
    "project-statuses",
    ids,
  );
  const [sort] = useProjectsSidebarSettings();
  const currentUserId = useQuery(api.auth.me, sort.showAll ? "skip" : {});
  const visible = sort.showAll
    ? allProjects
    : filterProjectsOwnedBy(allProjects, currentUserId);
  const statusById = new Map<string, ProjectStatusRow>(
    (statusRows ?? []).map((row) => [row.projectId, row]),
  );
  const listed = visible?.filter((project) =>
    PROJECT_LIST_STAGES.includes(
      projectListStage(project, statusById.get(project._id)),
    ),
  );
  const projects =
    listed === undefined
      ? undefined
      : sortProjectsForList(listed, sort.projectSortOrder);
  const repoById = new Map(repos.map((repo) => [repo._id, repo]));
  return {
    projects,
    withApps: projects?.flatMap((project) => {
      const repo = repoById.get(project.repoId);
      return repo ? [{ project, repo }] : [];
    }),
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
      className="space-y-0.5"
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
              status={status}
              leading={<ProjectStatusLeading project={project} status={status} />}
            />
          </ListEnter>
        );
      })}
      {showMore}
    </SharedLayoutNav>
  );
}

function ProjectsStatusList({
  repos,
  pathname,
  onNavigate,
}: SidebarNavProps & { repos: RepoWithLogo[] }) {
  const { withApps: rows, statusById } = useSidebarProjectRows(repos);
  const sandboxHidden = useSimpleViewPart("sandboxControls");
  const unreadOf = useOpenChatUnread(
    rows?.find((row) => isProjectSelected(row.repo, row.project, pathname))?.project,
  );
  if (rows === undefined) {
    return (
      <div className="flex items-center justify-center py-3">
        <Spinner size="sm" />
      </div>
    );
  }
  if (rows.length === 0) {
    return (
      <p className="px-2.5 py-3 text-center text-xs font-medium text-foreground">
        No projects
      </p>
    );
  }
  const sections = sectionRows(
    rows,
    (row) =>
      projectListSection(row.project, statusById.get(row.project._id), unreadOf(row.project)),
    sandboxHidden,
  );
  return sections.map((section) => (
    <div key={section.key}>
      {section.label === undefined ? null : (
        <SidebarSectionLabel label={section.label} />
      )}
      <ProjectRowsWithApp
        layoutId={`projects-nav-${section.key}`}
        rows={section.rows}
        statusById={statusById}
        pathname={pathname}
        onNavigate={onNavigate}
      />
    </div>
  ));
}

function ProjectRowsWithApp({
  layoutId,
  rows,
  statusById,
  pathname,
  onNavigate,
}: SidebarNavProps & {
  layoutId: string;
  rows: Array<{ project: ProjectRow; repo: RepoWithLogo }>;
  statusById: ReadonlyMap<string, ProjectStatusRow>;
}) {
  return (
    <SharedLayoutNav layoutId={layoutId} className="space-y-0.5">
      {rows.map(({ project, repo }, index) => {
        const status = statusById.get(project._id);
        return (
          <ListEnter key={project._id} index={index} fast>
            <SidebarProjectRow
              project={project}
              repo={repo}
              pathname={pathname}
              onNavigate={onNavigate}
              status={status}
              leading={
                <ProjectStatusLeading project={project} status={status} app={repo} />
              }
            />
          </ListEnter>
        );
      })}
    </SharedLayoutNav>
  );
}

function ProjectsStageGroups({
  repos,
  pathname,
  onNavigate,
}: SidebarNavProps & { repos: RepoWithLogo[] }) {
  const { withApps: rows, statusById } = useSidebarProjectRows(repos);
  const [closed, setClosed] = useLocalStorage<ProjectStage[]>(
    "eva:projects-stage-groups-closed:v1",
    [],
  );
  if (rows === undefined) {
    return (
      <div className="flex items-center justify-center py-3">
        <Spinner size="sm" />
      </div>
    );
  }
  return PROJECT_LIST_STAGES.map((stage) => {
    const stageRows = rows.filter(
      ({ project }) =>
        projectListStage(project, statusById.get(project._id)) === stage,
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
          <ProjectRowsWithApp
            layoutId={`projects-nav-${stage}`}
            rows={stageRows}
            statusById={statusById}
            pathname={pathname}
            onNavigate={onNavigate}
          />
        )}
      </RepoSectionGroup>
    );
  });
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
  status,
  leading,
}: SidebarNavProps & {
  project: ProjectRow;
  repo: RepoWithLogo;
  status: ProjectStatusRow | undefined;
  leading: ReactNode;
}) {
  const href = projectHref(repo, project);
  const [layout] = useProjectsSidebarLayout();
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const projectArchive = useProjectArchive(
    () => project.repoId,
    () => {},
  );
  const { menuProps } = useProjectMenu({
    repoId: project.repoId,
    projectId: project._id,
    title: project.title,
    description: project.description,
    projectLead: project.projectLead,
    href: href ?? undefined,
    showOpenInNewTab: true,
    showPrActions: false,
    branchName: project.branchName,
    archived: project.archivedAt !== undefined,
    completed: project.completedAt !== undefined,
    onArchive: () => projectArchive.requestSingle(project._id, project.title),
    onRenameRequest: () => setIsRenameOpen(true),
  });
  if (href === null) return null;
  const isSelected = isProjectSelected(repo, project, pathname);
  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <SharedLayoutNavSurface
            itemId={project._id}
            isActive={isSelected}
            className="group"
          >
            {layout === "folder" ? (
              <Link
                to={href}
                onClick={onNavigate}
                className={cn(
                  sidebarNavLinkClass(isSelected),
                  "flex-col items-stretch gap-1",
                )}
              >
                <div className="flex min-w-0 items-center gap-2">
                  {leading}
                  <span className="min-w-0 flex-1 truncate">
                    {project.title}
                  </span>
                  <UnreadDot show={project.hasUnread} />
                </div>
                <div className="flex min-w-0 items-center gap-2 opacity-60">
                  <div className="min-w-0 flex-1">
                    <SessionFolderAuthor
                      userId={project.projectLead ?? project.userId}
                    />
                  </div>
                  <SidebarRowTime at={projectActivityAt(project)} />
                </div>
              </Link>
            ) : (
              <SidebarListHoverCard
                title={project.title}
                preview={project.description}
                createdAt={project._creationTime}
                updatedAt={project.updatedAt}
                userId={project.projectLead ?? project.userId}
                details={
                  status ? (
                    <div className="flex flex-col items-start gap-2">
                      <ProjectStageBadge stage={status.stage} />
                      <ProjectStageCounts status={status} />
                    </div>
                  ) : null
                }
              >
                <Link
                  to={href}
                  onClick={onNavigate}
                  className={sidebarNavLinkClass(isSelected)}
                >
                  {leading}
                  <span className="min-w-0 flex-1 truncate">{project.title}</span>
                  <UnreadDot show={project.hasUnread} />
                </Link>
              </SidebarListHoverCard>

            )}
          </SharedLayoutNavSurface>
        </ContextMenuTrigger>
        <ContextMenuContent onClick={(event) => event.stopPropagation()}>
          <ProjectCardMenuItems
            variant="context"
            {...menuProps}
            onEdit={undefined}
          />
        </ContextMenuContent>
      </ContextMenu>
      <ProjectRenameDialog
        project={project}
        open={isRenameOpen}
        onClose={() => setIsRenameOpen(false)}
      />
      <ProjectArchiveDialog
        target={projectArchive.target}
        onClose={projectArchive.close}
        onConfirm={projectArchive.confirm}
        isArchiving={projectArchive.isArchiving}
      />
    </>
  );
}

function ProjectStatusLeading({
  project,
  status,
  app,
}: {
  project: ProjectRow;
  status: ProjectStatusRow | undefined;
  app?: RepoWithLogo;
}) {
  const simpleSandboxControls = useSimpleViewPart("sandboxControls");
  const mark = projectListLeadingMark(project, status);
  if (mark === undefined && app !== undefined) return <AppLeading repo={app} />;
  const display = projectSandboxDisplayStatus(project);
  if (mark === undefined && !showsSandboxStatusDot(display, simpleSandboxControls)) {
    return null;
  }
  const style = SANDBOX_STATUS_STYLES[display];
  return (
    <SessionStatusLeading
      label={style.label}
      dotClassName={style.dot}
      isExecuting={mark === "running"}
      isAwaitingAnswer={mark === "awaiting_answer"}
    />
  );
}

function AppLeading({ repo }: { repo: RepoWithLogo }) {
  return (
    <span className={SESSIONS_LEADING_SLOT} title={repoDisplayLabel(repo)}>
      <AppLogo repo={repo} size={14} />
    </span>
  );
}
