import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import type { FunctionReturnType } from "convex/server";
import { api, type Id } from "@eva/backend";
import {
  PROJECT_ROUTINES_TAB_LABEL,
  ROUTINE_LAST_RUN_FAILED_LABEL,
  ROUTINES_EMPTY_LABEL,
  recurringRoutineLabel,
  routineStartLabel,
  routineTitle,
} from "@eva/shared/projectView";
import { IconDots, IconTrash } from "@tabler/icons-react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Switch,
  cn,
  toast,
} from "@vvedantb/ui";

type RecurringRoutine = FunctionReturnType<
  typeof api.projects.listRoutines
>[number];

const ROW_CLASS = "flex items-center gap-3 rounded-surface bg-secondary px-3 py-2";

/**
 * The coordinator rail's Routines tab: the project's scheduled tasks, soonest
 * first (`projects.listScheduledTasks`, Cancel ends the schedule and the
 * task), then its recurring routines (`projects.listRoutines`, an on/off
 * switch and Delete in the ⋯ menu).
 */
export function ProjectRoutinesPanel({
  projectId,
}: {
  projectId: Id<"projects">;
}) {
  const scheduled = useQuery(api.projects.listScheduledTasks, { projectId });
  const recurring = useQuery(api.projects.listRoutines, { projectId });
  const cancel = useMutation(api.projects.cancelScheduledTask);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 px-4 pt-3 pb-2">
        <h2 className="text-sm font-medium text-foreground">
          {PROJECT_ROUTINES_TAB_LABEL}
        </h2>
      </div>
      {scheduled?.length === 0 && recurring?.length === 0 ? (
        <p className="px-4 py-2 text-sm text-muted-foreground">
          {ROUTINES_EMPTY_LABEL}
        </p>
      ) : (
        <ul className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 pb-3">
          {scheduled?.map((routine) => (
            <li key={routine.taskId} className={ROW_CLASS}>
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
          {recurring?.map((routine) => (
            <RecurringRoutineRow key={routine.id} routine={routine} />
          ))}
        </ul>
      )}
    </div>
  );
}

function RecurringRoutineRow({ routine }: { routine: RecurringRoutine }) {
  const setEnabled = useMutation(api.projects.setRoutineEnabled);
  const remove = useMutation(api.projects.deleteRoutine);
  const failed = routine.lastOutcome === "failed";

  return (
    <li className={ROW_CLASS}>
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "truncate text-sm",
            routine.enabled ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {routine.title}
        </p>
        <p className="text-xs tabular-nums text-muted-foreground">
          {recurringRoutineLabel(routine)}
          {failed ? (
            <span className="text-destructive">
              {" · "}
              {ROUTINE_LAST_RUN_FAILED_LABEL}
            </span>
          ) : null}
        </p>
      </div>
      <Switch
        checked={routine.enabled}
        aria-label={routine.title}
        onCheckedChange={(enabled) =>
          void setEnabled({ routineId: routine.id, enabled }).catch(() =>
            toast.error(
              enabled
                ? "Couldn't turn the routine on"
                : "Couldn't turn the routine off",
            ),
          )
        }
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            className="text-muted-foreground"
            aria-label="Routine options"
          >
            <IconDots size={14} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onClick={() =>
              void remove({ routineId: routine.id }).catch(() =>
                toast.error("Couldn't delete the routine"),
              )
            }
          >
            <IconTrash size={14} />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
