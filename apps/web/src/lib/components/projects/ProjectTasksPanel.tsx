import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { CenteredSpinner } from "@vvedantb/ui";
import { projectStatusCountsLine } from "@eva/shared/projectView";
import { ProjectProgressBar } from "./ProjectProgressBar";
import { ProjectTaskListPanel } from "./ProjectTaskListPanel";
import { useProjectTaskStatus } from "./useProjectStatus";

/**
 * The coordinator rail's Tasks tab: the title (no "+": people ask Eva in
 * chat for new tasks), a thin progress bar and the counts as one muted line,
 * then the tasks grouped Needs you, Working, Idle, Archived (with the tasks
 * archived on their own) as list sections. A row opens the task as a chat tab beside Eva
 * (`onOpenTask`); rows open as tabs are marked. An archived project's list is
 * read-only.
 */
export function ProjectTasksPanel({
  projectId,
  repoId,
  openTaskIds,
  onOpenTask,
}: {
  projectId: Id<"projects">;
  repoId: Id<"githubRepos">;
  openTaskIds: ReadonlySet<string>;
  onOpenTask: (taskNumId: number) => void;
}) {
  const { tasks, failedTaskIds, status } = useProjectTaskStatus(
    projectId,
    repoId,
  );
  const archivedTasks = useQuery(api.agentTasks.listByProject, {
    projectId,
    archived: true,
  });
  const isArchived =
    useQuery(api.projects.get, { id: projectId })?.archivedAt !== undefined;

  const openTask = (taskId: Id<"agentTasks">) => {
    const task = [...(tasks ?? []), ...(archivedTasks ?? [])].find(
      (row) => row._id === taskId,
    );
    if (task?.numId !== undefined) onOpenTask(task.numId);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-col gap-2 px-4 pt-3 pb-2">
        <div className="flex items-center gap-2">
          <h2 className="mr-auto text-sm font-medium text-foreground">Tasks</h2>
        </div>
        <ProjectProgressBar status={status} className="h-1" />
        {status ? (
          <p className="text-2xs tabular-nums text-muted-foreground">
            {projectStatusCountsLine(status.counts)}
          </p>
        ) : null}
      </div>
      <div className="min-h-0 flex-1">
        {tasks === undefined || archivedTasks === undefined ? (
          <CenteredSpinner label="Loading tasks" />
        ) : (
          <ProjectTaskListPanel
            projectId={projectId}
            tasks={tasks}
            archivedTasks={archivedTasks}
            readOnly={isArchived}
            failedTaskIds={failedTaskIds}
            onSelectTask={openTask}
            openTaskIds={openTaskIds}
            homeRepoId={repoId}
          />
        )}
      </div>
    </div>
  );
}
