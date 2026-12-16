import { Activity, type ReactNode } from "react";
import { projectEvaPath } from "@eva/shared";
import { projectPreviewCanStart } from "@eva/shared/projectPreview";
import type { Id } from "@eva/backend";
import { ProjectOverviewTab } from "@/lib/components/projects/ProjectOverviewTab";
import { ProjectPreviewTab } from "@/lib/components/projects/ProjectPreviewTab";
import type { OwnedSession } from "@/lib/components/sandbox/useOwnedSession";
import type { ProjectView } from "@/lib/components/projects/useProjectTaskTabs";
import { entityPathSegment } from "@/lib/numId";
import type { ProjectDetailProject } from "./projectDetailHelpers";

interface ProjectDetailMainContentProps {
  projectId: Id<"projects">;
  project: ProjectDetailProject;
  view: ProjectView;
  header: ReactNode;
  chatTabs: ReactNode;
  coordinatorContent: ReactNode;
  projectSession: OwnedSession;
  basePath: string;
  onOpenTask: (numId: number) => void;
}

/**
 * The project body: the coordinator (kept alive while hidden; the header and
 * tab row top its chat column, as on a session page), else the header and
 * tab row over the Details or Preview tab.
 */
export function ProjectDetailMainContent({
  projectId,
  project,
  view,
  header,
  chatTabs,
  coordinatorContent,
  projectSession,
  basePath,
  onOpenTask,
}: ProjectDetailMainContentProps) {
  const projectSegment = entityPathSegment(project);
  const documentsHref = projectSegment
    ? projectEvaPath(basePath, projectSegment, "documents")
    : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <Activity mode={view === "coordinator" ? "visible" : "hidden"}>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {coordinatorContent}
        </div>
      </Activity>
      {view === "overview" ? (
        <>
          {header}
          {chatTabs}
          <ProjectOverviewTab
            projectId={projectId}
            repoId={project.repoId}
            title={project.title}
            description={project.description}
            readOnly={project.archivedAt !== undefined}
            onOpenTask={onOpenTask}
            documentsHref={documentsHref}
          />
        </>
      ) : null}
      {view === "preview" ? (
        <>
          {header}
          {chatTabs}
          <div className="min-h-0 flex-1 overflow-hidden">
            <ProjectPreviewTab
              projectId={projectId}
              projectSession={projectSession}
              canStart={projectPreviewCanStart(project)}
            />
          </div>
        </>
      ) : null}
    </div>
  );
}
