import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { api } from "@eva/backend";
import {
  ROUTINES_TAB,
  ROUTINES_TAB_LABEL,
  ROUTINE_LAST_RUN_FAILED_LABEL,
  ROUTINES_EMPTY_LABEL,
  recurringRoutineLabel,
  routineStartLabel,
  routineTitle,
} from "@eva/shared/projectView";
import { IconCalendarRepeat, IconDots, IconTrash } from "@tabler/icons-react";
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
import { KeepAlivePane } from "@/lib/components/sandbox/KeepAlivePane";
import type { SandboxTabDescriptor } from "@/routes/_repo/$owner/$repo/sessions/_components/SandboxTabTrigger";

type RoutineOwner = FunctionArgs<typeof api.routines.list>["owner"];
type RecurringRoutine = FunctionReturnType<typeof api.routines.list>[number];

/** The Routines rail tab of a session's and a project's panel. */
export const ROUTINES_RAIL_TAB: SandboxTabDescriptor = {
  value: ROUTINES_TAB,
  label: ROUTINES_TAB_LABEL,
  icon: { kind: "component", Icon: IconCalendarRepeat },
};

const ROW_CLASS = "flex items-center gap-3 rounded-surface bg-secondary px-3 py-2";

export function RoutinesPane({
  owner,
  active,
}: {
  owner: RoutineOwner;
  active: boolean;
}) {
  return (
    <KeepAlivePane
      active={active}
      className="flex h-full min-h-0 flex-col overflow-hidden"
    >
      <RoutineList owner={owner} />
    </KeepAlivePane>
  );
}

function RoutineList({ owner }: { owner: RoutineOwner }) {
  const projectTasks = useQuery(
    api.projects.listScheduledTasks,
    owner.kind === "project" ? { projectId: owner.projectId } : "skip",
  );
  const scheduled = owner.kind === "project" ? projectTasks : [];
  const recurring = useQuery(api.routines.list, { owner });
  const cancel = useMutation(api.projects.cancelScheduledTask);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 px-4 pt-3 pb-2">
        <h2 className="text-sm font-medium text-foreground">
          {ROUTINES_TAB_LABEL}
        </h2>
      </div>
      {scheduled?.length === 0 && recurring?.length === 0 ? (
        <p className="px-4 py-2 text-sm text-muted-foreground">
          {ROUTINES_EMPTY_LABEL}
        </p>
      ) : (
        <ul className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 pb-3">
          {scheduled?.map((routine) => (
            <li key={routine.sessionId} className={ROW_CLASS}>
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
                  void cancel({ sessionId: routine.sessionId }).catch(() =>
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
  const setEnabled = useMutation(api.routines.setEnabled);
  const remove = useMutation(api.routines.remove);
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
