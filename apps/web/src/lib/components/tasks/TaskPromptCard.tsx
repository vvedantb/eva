import type { MouseEvent } from "react";
import { taskScheduledAt, type Id } from "@eva/backend";
import dayjs from "@eva/shared/dates";
import { WITH_COORDINATOR_LABEL } from "@eva/shared/projectView";
import { promptCardAction } from "@eva/shared/quickTaskSessionPage";
import { IconCalendarClock } from "@tabler/icons-react";
import { Button, Surface } from "@vvedantb/ui";
import { SchedulePopover } from "./SchedulePopover";
import { TaskAttachments } from "./_components/TaskAttachments";
import { TaskDescription } from "./_components/TaskDescription";
import { TaskHeader } from "./_components/TaskHeader";
import { useTaskDetail } from "./useTaskDetail";

function keepCardLayoutUntilClick(event: MouseEvent) {
  event.preventDefault();
}

function saveOpenEdit() {
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
}

/** The saved prompt of a session that has not run yet, shown in its chat: edit it, then start it. */
export function TaskPromptCard({ taskId }: { taskId: Id<"sessions"> }) {
  const {
    task,
    hasActiveRun,
    isArchived,
    canEditTaskText,
    isStarting,
    executionError,
    handleStartExecution,
  } = useTaskDetail(taskId);
  if (!task) return null;
  const action = promptCardAction(task, {
    hasActiveRun,
    readOnly: isArchived,
  });
  const scheduledAt = taskScheduledAt(task);

  return (
    <Surface density="tight" className="min-w-0 max-w-full">
      <div className="flex min-w-0 flex-col gap-3">
        <TaskHeader
          numId={undefined}
          title={task.title}
          canEditTaskText={canEditTaskText}
          hasActiveRun={hasActiveRun}
          taskId={taskId}
        />
        <TaskDescription
          description={task.description}
          canEditTaskText={canEditTaskText}
          hasActiveRun={hasActiveRun}
          taskId={taskId}
          inline={true}
        />
        <TaskAttachments taskId={taskId} readOnly={isArchived} />
        {executionError !== null ? (
          <p role="alert" className="text-xs text-destructive">
            {executionError}
          </p>
        ) : null}
        {action === "with_eva" ? (
          <p className="text-xs text-muted-foreground">
            {WITH_COORDINATOR_LABEL}
          </p>
        ) : action === "start" ? (
          <div className="flex min-w-0 items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={isStarting}
              onMouseDown={keepCardLayoutUntilClick}
              onClick={() => {
                saveOpenEdit();
                void handleStartExecution();
              }}
            >
              Start
            </Button>
            {task.projectId === undefined ? (
              <SchedulePopover
                taskId={taskId}
                scheduledAt={scheduledAt}
                trigger={
                  <Button
                    type="button"
                    variant="secondary"
                    size={scheduledAt === undefined ? "icon-sm" : "sm"}
                    aria-label={
                      scheduledAt === undefined ? "Schedule" : undefined
                    }
                  >
                    <IconCalendarClock size={16} />
                    {scheduledAt === undefined
                      ? null
                      : dayjs(scheduledAt).format("MMM D, h:mm A")}
                  </Button>
                }
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </Surface>
  );
}
