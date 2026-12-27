import { projectActivityAt } from "@eva/shared/projectView";
import { workItemMark, workItemSandbox } from "@eva/shared";
import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import type { WorkApp, WorkProject, WorkProjectRow } from "@eva/shared/workRows";
import { Link } from "@tanstack/react-router";
import { IconFolder } from "@tabler/icons-react";
import { m } from "motion/react";
import { useState } from "react";
import {
  cn,
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
  UnreadDot,
} from "@vvedantb/ui";
import { AppLogo } from "@/lib/components/AppLogo";
import { MachineLine } from "@/lib/components/computers/MachineLine";
import { ProjectStageBadge } from "@/lib/components/projects/ProjectPhaseBadge";
import { ProjectStageCounts } from "@/lib/components/projects/ProjectStageCounts";
import { ProjectRenameDialog } from "@/lib/components/projects/ProjectRenameDialog";
import { ProjectCardMenuItems } from "@/lib/components/projects/_components/ProjectCardMenuItems";
import { useProjectMenu } from "@/lib/components/projects/_components/useProjectMenu";
import { ProjectArchiveDialog } from "@/routes/_repo/$owner/$repo/projects/_components/ProjectArchiveDialog";
import { useProjectArchive } from "@/routes/_repo/$owner/$repo/projects/_components/useProjectArchive";
import {
  SANDBOX_STATUS_STYLES,
  showsSandboxStatusDot,
} from "@/lib/components/sandbox/sandboxStatusStyles";
import { SessionStatusLeading } from "@/lib/components/sidebar/SidebarSessionItem";
import {
  SessionFolderAuthor,
  SidebarListHoverCard,
} from "@/lib/components/sidebar/SidebarListHoverCard";
import { SidebarRowTime } from "@/lib/components/sidebar/_components/SidebarRowTime";
import { repoSubPathMatches } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import {
  SESSIONS_LEADING_SLOT,
  SESSIONS_TEXT_INDENT,
} from "@/lib/components/sidebar/_utils/sessionsSidebarLayout";
import { sidebarRowPresence } from "@/lib/components/sidebar/_utils/sidebarRowPresence";
import {
  SharedLayoutNavSurface,
  sidebarNavLinkClass,
} from "@/lib/components/sidebar/SharedLayoutNav";
import { useSessionsSidebarSettings } from "@/lib/components/sidebar/useSessionsSidebarSettings";
import { entityPathSegment } from "@/lib/numId";
import { repoHref } from "@/lib/utils/repoUrl";
import { repoDisplayLabel } from "@/lib/utils/repoGrouping";

function projectHref(repo: WorkApp, project: WorkProject): string | null {
  const segment = entityPathSegment(project);
  return segment
    ? `${repoHref(repo.owner, repo.name, repo.rootDirectory)}/projects/${segment}`
    : null;
}

export function isProjectSelected(
  { repo, project }: WorkProjectRow,
  pathname: string,
): boolean {
  const segment = entityPathSegment(project);
  return (
    segment !== null &&
    repoSubPathMatches(repo, pathname, `/projects/${segment}`)
  );
}

/** A project in the Work sidebar. The folder before its title tells it from a session. */
export function SidebarProjectRow({
  row,
  isSelected,
  showApp,
  onNavigate,
}: {
  row: WorkProjectRow;
  isSelected: boolean;
  showApp: boolean;
  onNavigate?: () => void;
}) {
  const { project, repo, status } = row;
  const href = projectHref(repo, project);
  const { settings } = useSessionsSidebarSettings();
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
    creatorId: project.userId,
    personal: project.personal,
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
  const leading = (
    <>
      <ProjectStatusLeading row={row} showApp={showApp} />
      <IconFolder
        size={14}
        className="shrink-0 text-muted-foreground"
        title="Project"
      />
    </>
  );
  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <m.div {...sidebarRowPresence}>
            <SharedLayoutNavSurface
              itemId={project._id}
              isActive={isSelected}
              className="group"
            >
              {settings.layout === "folder" ? (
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
                  <div
                    className={cn(
                      "flex min-w-0 items-center gap-2 opacity-60",
                      SESSIONS_TEXT_INDENT,
                    )}
                  >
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
                  app={repo}
                  title={project.title}
                  preview={project.description}
                  createdAt={project._creationTime}
                  updatedAt={project.updatedAt}
                  userId={project.projectLead ?? project.userId}
                  details={
                    <div className="flex flex-col items-start gap-2">
                      {status ? (
                        <>
                          <ProjectStageBadge stage={status.stage} />
                          <ProjectStageCounts status={status} />
                        </>
                      ) : null}
                      <MachineLine id={project._id} />
                    </div>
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
          </m.div>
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
  row,
  showApp,
}: {
  row: WorkProjectRow;
  showApp: boolean;
}) {
  const simpleSandboxControls = useSimpleViewPart("sandboxControls");
  const mark = workItemMark(row);
  if (mark === undefined && showApp) {
    return (
      <span
        className={SESSIONS_LEADING_SLOT}
        title={repoDisplayLabel(row.repo)}
      >
        <AppLogo repo={row.repo} size={18} />
      </span>
    );
  }
  const display = workItemSandbox(row);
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
