import { Activity, type ReactNode } from "react";
import type { Id } from "@eva/backend";
import { ProjectOverviewTab } from "@/lib/components/projects/ProjectOverviewTab";
import { ProjectTaskView } from "@/lib/components/projects/ProjectTaskView";
import type { ProjectView } from "@/lib/components/projects/useProjectTaskTabs";
import { entityPathSegment, type EntityResolveStatus } from "@/lib/numId";
import type { ProjectDetailProject } from "./projectDetailHelpers";

interface ProjectDetailMainContentProps {
  projectId: Id<"projects">;
  project: ProjectDetailProject;
  view: ProjectView;
  header: ReactNode;
  chatTabs: ReactNode;
  coordinatorContent: ReactNode;
  basePath: string;
  selectedTaskId?: Id<"agentTasks">;
  selectedTaskStatus?: EntityResolveStatus;
}

/**
 * The project body: the coordinator (kept alive while hidden; the header and
 * tab row top its chat column, as on a session page), else the header and
 * tab row over the overview (the Project tab) or a task's full page.
 */
export function ProjectDetailMainContent({
  projectId,
  project,
  view,
  header,
  chatTabs,
  coordinatorContent,
  basePath,
  selectedTaskId,
  selectedTaskStatus,
}: ProjectDetailMainContentProps) {
  const projectSegment = entityPathSegment(project);
  const projectHref = projectSegment
    ? `${basePath}/projects/${projectSegment}`
    : `${basePath}/projects`;
  const documentsHref = projectSegment
    ? `${projectHref}/sandbox/documents`
    : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <Activity mode={view === "coordinator" ? "visible" : "hidden"}>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {coordinatorContent}
        </div>
      </Activity>
      {view === "coordinator" ? null : (
        <>
          {header}
          {chatTabs}
          {view === "overview" ? (
            <ProjectOverviewTab
              projectId={projectId}
              repoId={project.repoId}
              title={project.title}
              description={project.description}
              readOnly={project.archivedAt !== undefined}
              projectHref={projectHref}
              documentsHref={documentsHref}
            />
          ) : (
            <ProjectTaskView
              projectId={projectId}
              repoId={project.repoId}
              projectNumId={project.numId}
              coordinatorHref={`${projectHref}/sandbox/tasks`}
              documentsHref={documentsHref}
              taskId={selectedTaskId}
              taskStatus={selectedTaskStatus}
            />
          )}
        </>
      )}
    </div>
  );
}
