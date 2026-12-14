import { useQuery } from "convex-helpers/react/cache/hooks";
import { Navigate } from "@tanstack/react-router";
import { api, type Doc } from "@eva/backend";
import { projectTaskPath } from "@eva/shared";
import { Spinner } from "@vvedantb/ui";
import { EntityNotFound } from "@/lib/components/EntityNotFound";
import { useRepo } from "@/lib/contexts/RepoContext";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";

/**
 * A project task opened on the quick task page (a `/quick-tasks/N` link): it
 * goes to its project page with its chat tab selected (`projectTaskPath`).
 */
export function ProjectTaskPageRedirect({ task }: { task: Doc<"agentTasks"> }) {
  const { basePath } = useRepo();
  const project = useQuery(
    api.projects.get,
    task.projectId === undefined ? "skip" : { id: task.projectId },
  );
  if (project === undefined) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner variant="circle" size="sm" className="size-5" />
      </div>
    );
  }
  if (project?.numId === undefined || task.numId === undefined) {
    return <EntityNotFound entityLabel="task" />;
  }
  return (
    <Navigate
      to={toInternalRepoHref(
        projectTaskPath(basePath, project.numId, task.numId),
      )}
      replace
    />
  );
}
