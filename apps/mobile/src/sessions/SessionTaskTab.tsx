import { api, taskScheduledAt, type Id } from "@eva/backend";
import { PRIORITY_LABELS, TASK_STATUS_LABELS } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { sessionTaskId } from "@eva/shared/quickTaskSessionPage";
import {
  canEditTaskText,
  getUserDisplayName,
  taskTextLockReason,
} from "@eva/shared/taskDetail";
import {
  IconCalendarClock,
  IconClock,
  IconFolder,
  IconPlayerPlay,
  IconTag,
  IconUserPlus,
} from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import dayjs from "dayjs";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FooterSheet } from "@/chat/ComposerFooter";
import {
  PrioritySheet,
  ProjectSheet,
  ReviewerSheet,
  TagsSheet,
  TaskStatusRows,
} from "@/quickTasks/OptionChips";
import { PriorityIcon } from "@/quickTasks/PriorityIcon";
import { statusAppearance } from "@/quickTasks/statusAppearance";
import { TaskActivity } from "@/quickTasks/TaskActivity";
import { TaskFiles } from "@/quickTasks/TaskFiles";
import { TaskModelRow } from "@/quickTasks/TaskModelRow";
import { TaskSubscribers } from "@/quickTasks/TaskSubscribers";
import { TaskDescription, TaskTitle } from "@/quickTasks/TaskText";
import { useTaskChatModel } from "@/quickTasks/useTaskChatModel";
import { ArchivedBar } from "@/ui/ArchivedBar";
import { FieldGroup, FieldRow } from "@/ui/FieldRows";
import { InitialsAvatar } from "@/ui/InitialsAvatar";
import { ScheduleSheet } from "@/ui/ScheduleSheet";
import { useScheme } from "@/ui/theme";

type Chat = FunctionReturnType<typeof api.chats.get>;
type SessionRow = FunctionReturnType<typeof api.sessions.get>;
type SessionTask = NonNullable<FunctionReturnType<typeof api.agentTasks.get>>;
type User = FunctionReturnType<typeof api.users.listAll>[number];
type Field = "status" | "priority" | "reviewer" | "tags" | "project";

/** Whether a chat has a Task tab: still loading, none, or the session's task record. */
export type SessionTaskState =
  | { kind: "loading" }
  | { kind: "none" }
  | { kind: "task"; task: SessionTask };

/**
 * The task record behind a chat's Task tab (`sessionTaskId`): a standalone
 * session's own, or, before `quickTasksToSessions` runs, the projectless task
 * that owns its session. A project, a project task or a missing record has none.
 */
export function useSessionTask(chat: Chat | undefined, sessionRow: SessionRow | undefined): SessionTaskState {
  const ownerTaskId = sessionRow ? sessionTaskId(sessionRow.owner) : undefined;
  const taskId = chat?.session ? ownerTaskId : chat?.task?.id;
  const task = useQuery(api.agentTasks.get, taskId ? { id: taskId } : "skip");
  if (!chat || (chat.session && sessionRow === undefined)) return { kind: "loading" };
  if (taskId === undefined) return { kind: "none" };
  if (task === undefined) return { kind: "loading" };
  if (task === null || task.projectId !== undefined) return { kind: "none" };
  return { kind: "task", task };
}

/**
 * A session's Task tab, as the web `TaskDetailInline` on a phone, in one
 * column: the title, the schedule, the description, the attachments, the
 * Properties (Status, Priority, Code Reviewer, Model, Labels, Project, each a
 * sheet that writes at once), then Activity (subscribers and the timeline).
 * The title and the description edit in place while the web allows it
 * (`canEditTaskText`). The bottom bar holds Run Eva and Schedule while the
 * task can run; `onRan` follows a started run. A done (archived) record is
 * read-only under its `ArchivedBar`.
 */
export function SessionTaskTab({
  task,
  repoId,
  onRan,
}: {
  task: SessionTask;
  repoId: Id<"githubRepos">;
  onRan: () => void;
}) {
  const users = useQuery(api.users.listAll, {});
  const projects = useQuery(api.projects.list, { repoId });
  const tasks = useQuery(api.agentTasks.getAllTasks, { repoId });
  const runFacts = useQuery(api.agentTasks.getRunFacts, { taskId: task._id });
  const hasActiveRun = runFacts?.hasActiveRun ?? false;
  const readOnly = task.archivedAt !== undefined;
  const theme = EVA_THEME[useScheme()];
  const updateTask = useMutation(api.agentTasks.update);
  const taskModel = useTaskChatModel(task._id);
  const allTags = [...new Set((tasks ?? []).flatMap((entry) => entry.tags ?? []))].sort();

  const editable = !readOnly && runFacts !== undefined && canEditTaskText(task.status, hasActiveRun);
  const update: UpdateTask = (fields, failure) => {
    updateTask({ id: task._id, ...fields }).catch(() => toast.error(failure));
  };
  const creator = users?.find((user) => user._id === task.createdBy);
  const scheduledAt = taskScheduledAt(task);
  const [scheduling, setScheduling] = useState(false);
  const schedule = useMutation(api.agentTasks.scheduleExecution);
  const updateSchedule = useMutation(api.agentTasks.updateScheduledExecution);
  const cancelSchedule = useMutation(api.agentTasks.cancelScheduledExecution);
  const pendingSchedule = task.status === "todo" ? scheduledAt : undefined;
  const writeSchedule = (write: Promise<unknown>, done: string, failure: string) => {
    setScheduling(false);
    write.then(() => toast.success(done)).catch(() => toast.error(failure));
  };

  return (
    <View className="flex-1">
      {readOnly ? <ArchivedBar kind="task" /> : null}
      <KeyboardAwareScrollView
        bottomOffset={16}
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 8,
          paddingBottom: 24,
        }}
      >
        <TaskTitle
          title={task.title}
          editable={editable}
          lockReason={
            runFacts === undefined
              ? undefined
              : taskTextLockReason(hasActiveRun, "Title")
          }
          onSave={(title) => update({ title }, "Couldn't rename the task")}
        />
        {scheduledAt ? (
          <Pressable
            accessibilityRole={task.status === "todo" && !readOnly ? "button" : "text"}
            accessibilityHint={task.status === "todo" && !readOnly ? "Changes or removes the schedule" : undefined}
            disabled={task.status !== "todo" || readOnly}
            onPress={() => setScheduling(true)}
            hitSlop={{ top: 8, bottom: 8 }}
            className="mt-2 flex-row items-center gap-1.5 self-start rounded-full px-2.5 py-1 active:opacity-70"
            style={{ backgroundColor: withAlpha(theme.primary, 0.1) }}
          >
            <IconClock size={12} color={theme.primary} />
            <Text
              className="font-instrument-sans-medium text-xs"
              style={{ color: theme.primary, fontWeight: "500" }}
            >
              {`${task.status === "todo" ? "Scheduled for" : "Was scheduled for"} ${dayjs(scheduledAt).format("MMM D, h:mm A")}`}
            </Text>
          </Pressable>
        ) : null}

        <View className="mt-4 gap-2">
          <TaskDescription
            description={task.description}
            repoId={repoId}
            model={taskModel}
            editable={editable}
            onSave={(description) =>
              update({ description }, "Couldn't save the description")
            }
          />
        </View>
        <TaskFiles taskId={task._id} readOnly={readOnly} />

        <TaskProperties
          task={task}
          users={users}
          projects={projects}
          allTags={allTags}
          update={update}
          readOnly={readOnly}
        />

        <FieldGroup title="Activity">
          <TaskSubscribers taskId={task._id} users={users} />
          <View className="px-1 pt-1">
            <TaskActivity
              taskId={task._id}
              createdAt={task.createdAt}
              creator={creator}
              users={users}
            />
          </View>
        </FieldGroup>
      </KeyboardAwareScrollView>
      <ScheduleSheet
        open={scheduling}
        onOpenChange={setScheduling}
        title="Schedule run"
        scheduledAt={pendingSchedule}
        onSchedule={(at) =>
          pendingSchedule === undefined
            ? writeSchedule(schedule({ id: task._id, scheduledAt: at }), "Task scheduled", "Couldn't schedule task")
            : writeSchedule(updateSchedule({ id: task._id, scheduledAt: at }), "Schedule updated", "Couldn't update schedule")
        }
        onRemove={() => writeSchedule(cancelSchedule({ id: task._id }), "Schedule removed", "Couldn't remove schedule")}
      />
      <TaskDock
        task={task}
        hasRuns={runFacts?.hasRuns}
        hasActiveRun={hasActiveRun}
        onSchedule={() => setScheduling(true)}
        onRan={onRan}
      />
    </View>
  );
}

type UpdateTask = (
  fields: Omit<FunctionArgs<typeof api.agentTasks.update>, "id">,
  failure: string,
) => void;

function TaskProperties({
  task,
  users,
  projects,
  allTags,
  update,
  readOnly,
}: {
  task: SessionTask;
  users: User[] | undefined;
  projects: FunctionReturnType<typeof api.projects.list> | undefined;
  allTags: string[];
  update: UpdateTask;
  readOnly: boolean;
}) {
  const scheme = useScheme();
  const muted = EVA_THEME[scheme].mutedForeground;
  const updateStatus = useMutation(api.agentTasks.updateStatus);
  const [field, setField] = useState<Field | null>(null);
  const openField = (next: Field) => (readOnly ? undefined : () => setField(next));
  const reviewer = task.assignedTo
    ? users?.find((user) => user._id === task.assignedTo)
    : undefined;
  const project = task.projectId
    ? projects?.find((entry) => entry._id === task.projectId)
    : undefined;
  const status =
    task.status === "draft" ? undefined : statusAppearance(task.status, scheme);
  return (
    <>
      <FieldGroup title="Properties">
        {status ? (
          <FieldRow
            label="Status"
            icon={<status.icon size={16} color={status.text} />}
            value={TASK_STATUS_LABELS[task.status]}
            color={status.text}
            onPress={openField("status")}
          />
        ) : null}
        <FieldRow
          label="Priority"
          icon={<PriorityIcon level={task.priority} />}
          value={task.priority ? PRIORITY_LABELS[task.priority] : "Priority"}
          color={task.priority ? undefined : muted}
          onPress={openField("priority")}
        />
        <FieldRow
          label="Code Reviewer"
          icon={
            reviewer ? (
              <InitialsAvatar user={reviewer} size={16} />
            ) : (
              <IconUserPlus size={16} color={muted} />
            )
          }
          value={reviewer ? getUserDisplayName(reviewer) : "Code Reviewer"}
          color={reviewer ? undefined : muted}
          onPress={openField("reviewer")}
        />
        {task.repoId ? <TaskModelRow taskId={task._id} repoId={task.repoId} readOnly={readOnly} /> : null}
        <FieldRow
          label="Labels"
          icon={<IconTag size={16} color={muted} />}
          value={
            task.tags && task.tags.length > 0 ? task.tags.join(", ") : "Labels"
          }
          color={task.tags && task.tags.length > 0 ? undefined : muted}
          onPress={openField("tags")}
        />
        <FieldRow
          label="Project"
          icon={<IconFolder size={16} color={muted} />}
          value={project ? project.title : "Project"}
          color={project ? undefined : muted}
          onPress={openField("project")}
        />
      </FieldGroup>
      <FooterSheet
        open={field === "status"}
        onOpenChange={(open) => setField(open ? "status" : null)}
        title="Status"
      >
        <TaskStatusRows
          value={task.status}
          onPick={(next) => {
            setField(null);
            updateStatus({ id: task._id, status: next }).catch(() =>
              toast.error("Couldn't change the status"),
            );
          }}
        />
      </FooterSheet>
      <PrioritySheet
        open={field === "priority"}
        onOpenChange={(open) => setField(open ? "priority" : null)}
        value={task.priority}
        onChange={(priority) =>
          update({ priority: priority ?? null }, "Couldn't change the priority")
        }
      />
      <ReviewerSheet
        open={field === "reviewer"}
        onOpenChange={(open) => setField(open ? "reviewer" : null)}
        users={users}
        value={task.assignedTo}
        onChange={(assignedTo) =>
          update({ assignedTo: assignedTo ?? null }, "Couldn't assign the task")
        }
      />
      <TagsSheet
        open={field === "tags"}
        onOpenChange={(open) => setField(open ? "tags" : null)}
        allTags={allTags}
        value={task.tags ?? []}
        onChange={(tags) => update({ tags }, "Couldn't change the labels")}
      />
      <ProjectSheet
        open={field === "project"}
        onOpenChange={(open) => setField(open ? "project" : null)}
        projects={projects}
        value={task.projectId}
        onChange={(projectId) =>
          update(
            { projectId: projectId ?? null },
            "Couldn't change the project",
          )
        }
      />
    </>
  );
}

function TaskDock({
  task,
  hasRuns,
  hasActiveRun,
  onSchedule,
  onRan,
}: {
  task: SessionTask;
  hasRuns: boolean | undefined;
  hasActiveRun: boolean;
  onSchedule: () => void;
  onRan: () => void;
}) {
  const insets = useSafeAreaInsets();
  const theme = EVA_THEME[useScheme()];
  const startExecution = useMutation(api.agentTasks.startExecution);
  const [busy, setBusy] = useState(false);
  const canRun =
    task.archivedAt === undefined &&
    hasRuns !== undefined &&
    ((task.status === "todo" && !hasRuns) ||
      (task.status === "in_progress" && !hasActiveRun));
  if (!canRun) return <View style={{ paddingBottom: insets.bottom }} />;
  const run = async () => {
    setBusy(true);
    try {
      await startExecution({ id: task._id });
      onRan();
    } catch {
      toast.error("Couldn't start task");
    }
    setBusy(false);
  };
  return (
    <View
      className="flex-row gap-2 px-4 pt-2"
      style={{ paddingBottom: insets.bottom + 12 }}
    >
      <View className="min-w-0 flex-1">
        <Button
          loading={busy}
          disabled={busy}
          leftIcon={
            <IconPlayerPlay size={16} color={theme.primaryForeground} />
          }
          onPress={() => void run()}
        >
          Run Eva
        </Button>
      </View>
      {task.status === "todo" ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Schedule run"
          onPress={onSchedule}
          className="h-11 w-11 items-center justify-center rounded-xl active:opacity-70"
          style={{ backgroundColor: theme.secondary }}
        >
          <IconCalendarClock size={18} color={theme.secondaryForeground} />
        </Pressable>
      ) : null}
    </View>
  );
}
