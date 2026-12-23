import { api, taskScheduledAt, type Id } from "@eva/backend";
import { useTaskChatModel } from "@/quickTasks/useTaskChatModel";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { WITH_COORDINATOR_LABEL, type ProjectTaskRow } from "@eva/shared/projectView";
import { promptCardAction } from "@eva/shared/quickTaskSessionPage";
import { canEditTaskText, taskTextLockReason } from "@eva/shared/taskDetail";
import { IconCalendarClock } from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs } from "convex/server";
import dayjs from "dayjs";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { TaskFiles } from "@/quickTasks/TaskFiles";
import { TaskDescription, TaskTitle } from "@/quickTasks/TaskText";
import { ScheduleSheet } from "@/ui/ScheduleSheet";
import { useScheme, XS_TRACKING } from "@/ui/theme";

type PromptTask = ProjectTaskRow & {
  _id: Id<"sessions">;
  title: string;
  description?: string;
  projectId?: Id<"projects">;
};

/** The saved prompt of a session that has not run yet, shown in its chat: edit it, then start it. */
export function SessionPromptCard({
  task,
  repoId,
  readOnly,
}: {
  task: PromptTask;
  repoId: Id<"githubRepos">;
  readOnly: boolean;
}) {
  const theme = EVA_THEME[useScheme()];
  const runFacts = useQuery(api.sessions.getRunFacts, { sessionId: task._id });
  const taskModel = useTaskChatModel(task._id);
  const updateTask = useMutation(api.sessions.updateWork);
  const startExecution = useMutation(api.sessions.startExecution);
  const [busy, setBusy] = useState(false);
  const [editingText, setEditingText] = useState(false);
  const hasActiveRun = runFacts?.hasActiveRun ?? false;
  const editable = !readOnly && runFacts !== undefined && canEditTaskText(task.workStatus, hasActiveRun);
  const action = runFacts === undefined ? undefined : promptCardAction(task, { hasActiveRun, readOnly });
  const update = (fields: Omit<FunctionArgs<typeof api.sessions.updateWork>, "id">, failure: string) => {
    updateTask({ id: task._id, ...fields }).catch(() => toast.error(failure));
  };
  const act = <Result,>(write: Promise<Result>, failure: string) => {
    setBusy(true);
    write.catch(() => toast.error(failure)).finally(() => setBusy(false));
  };
  return (
    <View className="gap-3 rounded-2xl p-3" style={{ backgroundColor: theme.muted }}>
      <TaskTitle
        title={task.title}
        editable={editable}
        lockReason={runFacts === undefined ? undefined : taskTextLockReason(hasActiveRun, "Title")}
        onSave={(title) => update({ title }, "Couldn't rename the task")}
      />
      <TaskDescription
        description={task.description}
        repoId={repoId}
        model={taskModel}
        editable={editable}
        onEditingChange={setEditingText}
        onSave={(description) => update({ description }, "Couldn't save the description")}
      />
      <TaskFiles sessionId={task._id} readOnly={readOnly} />
      {action === "with_eva" ? (
        <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground, letterSpacing: XS_TRACKING }}>
          {WITH_COORDINATOR_LABEL}
        </Text>
      ) : action === "start" ? (
        <View className="flex-row items-center gap-2">
        <Button
          size="sm"
          fullWidth={false}
          loading={busy}
          disabled={busy || editingText}
          onPress={() => act(startExecution({ id: task._id }), "Couldn't start the task")}
        >
          Start
        </Button>
        {task.projectId === undefined ? <ScheduleButton task={task} /> : null}
        </View>
      ) : null}
    </View>
  );
}

function ScheduleButton({ task }: { task: PromptTask }) {
  const theme = EVA_THEME[useScheme()];
  const [open, setOpen] = useState(false);
  const schedule = useMutation(api.sessions.scheduleExecution);
  const updateSchedule = useMutation(api.sessions.updateScheduledExecution);
  const cancelSchedule = useMutation(api.sessions.cancelScheduledExecution);
  const scheduledAt = taskScheduledAt(task);
  const write = (result: Promise<null>, done: string, failure: string) => {
    setOpen(false);
    result.then(() => toast.success(done)).catch(() => toast.error(failure));
  };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={scheduledAt === undefined ? "Schedule" : `Scheduled for ${dayjs(scheduledAt).format("MMM D, h:mm A")}`}
        onPress={() => setOpen(true)}
        hitSlop={8}
        className="h-9 flex-row items-center gap-1.5 rounded-lg px-2.5 active:opacity-70"
        style={{ backgroundColor: theme.secondary }}
      >
        <IconCalendarClock size={16} color={theme.secondaryForeground} />
        {scheduledAt === undefined ? null : (
          <Text className="font-instrument-sans text-xs" style={{ color: theme.secondaryForeground, letterSpacing: XS_TRACKING }}>
            {dayjs(scheduledAt).format("MMM D, h:mm A")}
          </Text>
        )}
      </Pressable>
      <ScheduleSheet
        open={open}
        onOpenChange={setOpen}
        title="Schedule run"
        scheduledAt={scheduledAt}
        onSchedule={(at) =>
          scheduledAt === undefined
            ? write(schedule({ id: task._id, scheduledAt: at }), "Task scheduled", "Couldn't schedule task")
            : write(updateSchedule({ id: task._id, scheduledAt: at }), "Schedule updated", "Couldn't update schedule")
        }
        onRemove={() => write(cancelSchedule({ id: task._id }), "Schedule removed", "Couldn't remove schedule")}
      />
    </>
  );
}
