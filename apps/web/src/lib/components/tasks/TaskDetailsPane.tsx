import { IconClock } from "@tabler/icons-react";
import { taskScheduledAt, type Doc, type Id } from "@eva/backend";
import { Badge } from "@vvedantb/ui";
import dayjs from "@eva/shared/dates";
import { TaskHeader } from "./_components/TaskHeader";
import { TaskRepoBadges } from "./_components/TaskRepoBadges";
import { TaskDescription } from "./_components/TaskDescription";
import { TaskAttachments } from "./_components/TaskAttachments";
import { ActivityTimeline } from "./_components/ActivityTimeline";
import { TaskSubscribers } from "./_components/TaskSubscribers";
import { TaskReactionsProvider } from "./_components/TaskReactionsProvider";
import type { useTaskDetail } from "./useTaskDetail";

type TaskDetailsData = Pick<
  ReturnType<typeof useTaskDetail>,
  | "status"
  | "comments"
  | "taskActivity"
  | "users"
  | "creatorUser"
  | "hasActiveRun"
  | "isArchived"
  | "canEditTaskText"
>;

/**
 * A quick task's overview: title, prompt, attachments and activity with
 * comments, at full width. Status and the other properties live in the page
 * header (`TaskPropertiesMenu`). An archived task is read-only. A project task
 * has none of this: it is its chat.
 */
export function TaskDetailsPane({
  taskId,
  task,
  detail,
}: {
  taskId: Id<"agentTasks">;
  task: Doc<"agentTasks">;
  detail: TaskDetailsData;
}) {
  const {
    status,
    comments,
    taskActivity,
    users,
    creatorUser,
    hasActiveRun,
    isArchived,
    canEditTaskText: canEditText,
  } = detail;
  const scheduledAt = taskScheduledAt(task);

  const overview = (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 space-y-4 px-4 pt-4 @2xl:px-6 @2xl:pr-6 @2xl:pt-5">
        <div>
          <TaskHeader
            taskNumber={task.taskNumber}
            title={task.title}
            canEditTaskText={canEditText}
            hasActiveRun={hasActiveRun}
            taskId={taskId}
          />
          <TaskRepoBadges task={task} />
          {scheduledAt ? (
            <div className="mt-2 flex items-center gap-2">
              <Badge
                variant="outline"
                className="gap-1 text-xs font-normal text-muted-foreground"
              >
                <IconClock size={11} />
                {status === "todo" ? "Scheduled for" : "Was scheduled for"}{" "}
                {dayjs(scheduledAt).format("DD/MM/YYYY HH:mm")}
              </Badge>
            </div>
          ) : null}
        </div>
        <TaskDescription
          description={task.description}
          canEditTaskText={canEditText}
          hasActiveRun={hasActiveRun}
          taskId={taskId}
          inline={true}
        />

        <TaskAttachments taskId={taskId} readOnly={isArchived} />

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
          <div className="text-sm font-medium text-foreground">Activity</div>
          <TaskSubscribers taskId={taskId} users={users} />
        </div>
      </div>
      <div className="mt-3 flex flex-col sm:mt-4">
        <ActivityTimeline
          taskId={taskId}
          createdAt={task.createdAt}
          creatorUser={creatorUser}
          comments={comments}
          taskActivity={taskActivity}
          users={users}
          readOnly={isArchived}
        />
      </div>
    </div>
  );

  return (
    <TaskReactionsProvider taskId={taskId}>
      <div className="@container flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden scrollbar">
        <div className="mx-auto flex w-full max-w-4xl min-h-0 flex-1 flex-col">
          {overview}
        </div>
      </div>
    </TaskReactionsProvider>
  );
}
