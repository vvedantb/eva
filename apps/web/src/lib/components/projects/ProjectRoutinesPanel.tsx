import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import {
  PROJECT_ROUTINES_TAB_LABEL,
  ROUTINES_EMPTY_LABEL,
  routineStartLabel,
  routineTitle,
} from "@eva/shared/projectView";
import { Button, toast } from "@vvedantb/ui";

/**
 * The coordinator rail's Routines tab: the project's scheduled tasks, soonest
 * first (`projects.listScheduledTasks`). Cancel ends the schedule and the task
 * (`projects.cancelScheduledTask`). A row's trailing slot holds Cancel; a
 * later on/off switch sits there.
 */
export function ProjectRoutinesPanel({
  projectId,
}: {
  projectId: Id<"projects">;
}) {
  const routines = useQuery(api.projects.listScheduledTasks, { projectId });
  const cancel = useMutation(api.projects.cancelScheduledTask);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 px-4 pt-3 pb-2">
        <h2 className="text-sm font-medium text-foreground">
          {PROJECT_ROUTINES_TAB_LABEL}
        </h2>
      </div>
      {routines?.length === 0 ? (
        <p className="px-4 py-2 text-sm text-muted-foreground">
          {ROUTINES_EMPTY_LABEL}
        </p>
      ) : (
        <ul className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 pb-3">
          {routines?.map((routine) => (
            <li
              key={routine.taskId}
              className="flex items-center gap-3 rounded-surface bg-secondary px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-foreground">
                  {routineTitle(routine)}
                </p>
                <p className="text-xs tabular-nums text-muted-foreground">
                  {routineStartLabel(routine.scheduledAt)}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  void cancel({ taskId: routine.taskId }).catch(() =>
                    toast.error("Couldn't cancel the routine"),
                  )
                }
              >
                Cancel
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
