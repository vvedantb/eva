import { useQuery } from "convex-helpers/react/cache/hooks";
import { useNavigate } from "@tanstack/react-router";
import { api, type Id } from "@eva/backend";
import {
  PROJECT_TASK_LAYOUTS,
  PROJECT_TASK_LAYOUT_LABELS,
  projectStatusCountsLine,
} from "@eva/shared/projectView";
import { Button, Tabs, TabsList, TabsTrigger } from "@vvedantb/ui";
import { IconPlus } from "@tabler/icons-react";
import { useQueryState } from "nuqs";
import { projectTaskViewParser } from "@/lib/search-params";
import { entityPathSegment } from "@/lib/numId";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import { ProjectProgressBar } from "./ProjectProgressBar";
import { ProjectTaskListPanel } from "./ProjectTaskListPanel";
import { useProjectTaskStatus } from "./useProjectStatus";

/**
 * The coordinator rail's Tasks tab: the title with "+" (Eva's tab with her
 * composer focused, `onAskEva`) and the List / Board switch (`?taskView=`),
 * a thin progress bar and the counts as one muted line, then the tasks
 * grouped Needs you, Working, Idle, Archived (with the tasks archived on
 * their own), as list sections or board columns. A row opens the task as a chat tab beside Eva
 * (`onOpenTask`), else its full page; rows open as tabs are marked. An
 * archived project's list is read-only.
 */
export function ProjectTasksPanel({
  projectId,
  projectNumId,
  repoId,
  basePath,
  openTaskIds,
  onOpenTask,
  onAskEva,
}: {
  projectId: Id<"projects">;
  projectNumId: number | undefined;
  repoId: Id<"githubRepos">;
  basePath: string;
  openTaskIds?: ReadonlySet<string>;
  onOpenTask?: (taskNumId: number) => void;
  onAskEva: () => void;
}) {
  const navigate = useNavigate();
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
  const projectSegment = entityPathSegment({ numId: projectNumId });
  const [layout, setLayout] = useQueryState("taskView", projectTaskViewParser);

  const openTask = (taskId: Id<"agentTasks">) => {
    const task = [...(tasks ?? []), ...(archivedTasks ?? [])].find(
      (row) => row._id === taskId,
    );
    if (onOpenTask && task?.numId !== undefined) {
      onOpenTask(task.numId);
      return;
    }
    const taskSegment = task ? entityPathSegment(task) : null;
    if (!projectSegment || !taskSegment) return;
    void navigate({
      to: toInternalRepoHref(
        `${basePath}/projects/${projectSegment}/${taskSegment}`,
      ),
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-col gap-2 px-4 pt-3 pb-2">
        <div className="flex items-center gap-2">
          <h2 className="mr-auto text-sm font-medium text-foreground">Tasks</h2>
          <Tabs
            value={layout}
            onValueChange={(value) => {
              const next = PROJECT_TASK_LAYOUTS.find((view) => view === value);
              if (next) void setLayout(next);
            }}
          >
            <TabsList size="sm" variant="segmented" aria-label="Tasks layout">
              {PROJECT_TASK_LAYOUTS.map((view) => (
                <TabsTrigger key={view} value={view}>
                  {PROJECT_TASK_LAYOUT_LABELS[view]}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          {isArchived ? null : (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="New task"
              onClick={onAskEva}
            >
              <IconPlus size={14} />
            </Button>
          )}
        </div>
        <ProjectProgressBar status={status} className="h-1" />
        {status ? (
          <p className="text-2xs tabular-nums text-muted-foreground">
            {projectStatusCountsLine(status.counts)}
          </p>
        ) : null}
      </div>
      <div className="min-h-0 flex-1">
        <ProjectTaskListPanel
          projectId={projectId}
          layout={layout}
          tasks={tasks ?? []}
          archivedTasks={archivedTasks ?? []}
          readOnly={isArchived}
          failedTaskIds={failedTaskIds}
          onSelectTask={openTask}
          openTaskIds={openTaskIds}
          homeRepoId={repoId}
        />
      </div>
    </div>
  );
}
