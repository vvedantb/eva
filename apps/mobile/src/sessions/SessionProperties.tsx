import { api, type Id } from "@eva/backend";
import { BOARD_COLUMN_LABELS, PRIORITY_LABELS, boardColumn } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { useRepoTags } from "@eva/shared/pointInTimeQuery";
import { isPendingSession } from "@eva/shared/quickTaskSessionPage";
import { canEditTaskText } from "@eva/shared/taskDetail";
import { IconFolder, IconTag } from "@tabler/icons-react-native";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { useState } from "react";
import { View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ComputerRow } from "@/computers/ComputerRow";
import { FooterSheet } from "@/chat/ComposerFooter";
import {
  PrioritySheet,
  ProjectSheet,
  TagsSheet,
  TaskStatusRows,
} from "@/quickTasks/OptionChips";
import { PriorityIcon } from "@/quickTasks/PriorityIcon";
import { statusAppearance } from "@/quickTasks/statusAppearance";
import { TaskDescription } from "@/quickTasks/TaskText";
import { useTaskChatModel } from "@/quickTasks/useTaskChatModel";
import { ArchivedBar } from "@/ui/ArchivedBar";
import { FieldGroup, FieldRow } from "@/ui/FieldRows";
import { useScheme } from "@/ui/theme";

type Chat = FunctionReturnType<typeof api.chats.get>;
type SessionTask = NonNullable<FunctionReturnType<typeof api.sessions.getWork>>;
type Field = "status" | "priority" | "tags" | "project";

export type SessionTaskState =
  | { kind: "loading" }
  | { kind: "none" }
  | { kind: "task"; task: SessionTask };

/** The chat's session when it is a standalone session (not a project session). */
export function standaloneSession(chat: Chat | undefined) {
  return chat?.session?.projectId === undefined ? chat?.session : undefined;
}

export function useSessionTask(chat: Chat | undefined): SessionTaskState {
  const session = standaloneSession(chat);
  const task = useQuery(api.sessions.getWork, session ? { id: session.id } : "skip");
  if (!chat) return { kind: "loading" };
  if (session === undefined) return { kind: "none" };
  if (task === undefined) return { kind: "loading" };
  if (task === null || task.projectId !== undefined) return { kind: "none" };
  return { kind: "task", task };
}

export function SessionProperties({
  task,
  repoId,
}: {
  task: SessionTask;
  repoId: Id<"githubRepos">;
}) {
  const insets = useSafeAreaInsets();
  const projects = useQuery(api.projects.list, { repoId });
  const allTags = useRepoTags({ repoId }) ?? [];
  const readOnly = task.deletedAt !== undefined;
  const runFacts = useQuery(api.sessions.getRunFacts, { sessionId: task._id });
  const model = useTaskChatModel(task._id);
  const updateTask = useMutation(api.sessions.updateWork);
  const update: UpdateTask = (fields, failure) => {
    updateTask({ id: task._id, ...fields }).catch(() => toast.error(failure));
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
          paddingBottom: insets.bottom + 24,
        }}
      >
        {!runFacts || isPendingSession(task, runFacts.hasRuns) ? null : (
          <FieldGroup title="Description">
            <View className="px-2">
              <TaskDescription
                description={task.description}
                repoId={repoId}
                model={model}
                editable={!readOnly && canEditTaskText(task.workStatus, runFacts.hasActiveRun)}
                onSave={(description) => update({ description }, "Couldn't save the description")}
              />
            </View>
          </FieldGroup>
        )}
        <TaskProperties
          task={task}
          projects={projects}
          allTags={allTags}
          update={update}
          readOnly={readOnly}
        />
      </KeyboardAwareScrollView>
    </View>
  );
}

type UpdateTask = (
  fields: Omit<FunctionArgs<typeof api.sessions.updateWork>, "id">,
  failure: string,
) => void;

function TaskProperties({
  task,
  projects,
  allTags,
  update,
  readOnly,
}: {
  task: SessionTask;
  projects: FunctionReturnType<typeof api.projects.list> | undefined;
  allTags: string[];
  update: UpdateTask;
  readOnly: boolean;
}) {
  const scheme = useScheme();
  const muted = EVA_THEME[scheme].mutedForeground;
  const updateStatus = useMutation(api.sessions.updateStatus);
  const [field, setField] = useState<Field | null>(null);
  const openField = (next: Field) => (readOnly ? undefined : () => setField(next));
  const project = task.projectId
    ? projects?.find((entry) => entry._id === task.projectId)
    : undefined;
  const column = boardColumn(task);
  const status = task.workStatus === "draft" ? undefined : statusAppearance(column, scheme);
  return (
    <>
      <FieldGroup title="Properties">
        {status ? (
          <FieldRow
            label="Status"
            icon={<status.icon size={16} color={status.text} />}
            value={BOARD_COLUMN_LABELS[column]}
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
        {task.computerId === undefined ? null : <ComputerRow computerId={task.computerId} ownFolder={task.ownFolder} />}
      </FieldGroup>
      <FooterSheet
        open={field === "status"}
        onOpenChange={(open) => setField(open ? "status" : null)}
        title="Status"
      >
        <TaskStatusRows
          value={task.workStatus}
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
