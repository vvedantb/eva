import { api } from "@eva/backend";
import {
  conversationLinePrefix,
  forwardedAttachments,
  PROJECT_UPDATE_LABEL,
  systemLineKey,
  systemLines,
  systemMessageLabel,
  systemMessageSender,
  taskThreadEntries,
  taskThreadStatus,
  taskThreadTaskId,
  UPDATE_FOLD_COLLAPSE_LABEL,
  UPDATE_FOLD_EXPAND_LABEL,
  updateFoldLabel,
  VIEW_CONVERSATION_LABEL,
  VIEW_UPDATE_LABEL,
  type ConversationOpener,
  type ResolvedMediaEntry,
  type SystemLine,
  type TaskThread,
} from "@eva/shared";
import {
  COORDINATOR_SENDER_NAME,
  coordinatorExchangeTaskLabel,
  forwardedMediaNamesTask,
  forwardedTaskMedia,
} from "@eva/shared/coordinatorExchange";
import { EVA_THEME } from "@eva/shared/evaTheme";
import type { Doc } from "@eva/backend";
import { IconEva } from "@vvedantb/native-ui/brand";
import { Markdown } from "@vvedantb/native-ui/markdown";
import { useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { CoordinatorExchangeMessages } from "@/chat/CoordinatorExchangeMessages";
import { AgentMedia } from "@/chat/media/AgentMedia";
import { UserAttachments } from "@/chat/media/UserAttachments";
import { SentMessageLine, SystemMessageLabel, SystemMessageLine } from "@/chat/SystemMessageLine";
import { ViewedMessage } from "@/chat/TeammateTurn";
import { useScheme } from "@/ui/theme";

type LineMessage = Pick<
  Doc<"messages">,
  "role" | "content" | "sentToTask" | "coordinatorLink" | "orchestratorNotification" | "systemSender" | "quietReply"
> & { _id: string; timestamp?: number };

/**
 * One centered "<label> · View" line for a run of folded lines, as the web
 * `FoldedLines`. "View" shows `children` below it; "Hide" folds them.
 */
export function FoldedLines({ label, children }: { label: string; children: ReactNode }) {
  const theme = EVA_THEME[useScheme()];
  const [expanded, setExpanded] = useState(false);
  return (
    <View className="items-center gap-1">
      <Pressable
        onPress={() => setExpanded(!expanded)}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        hitSlop={8}
        className="max-w-full flex-row items-center gap-1.5 self-center px-2 py-1"
      >
        <SystemMessageLabel>{label}</SystemMessageLabel>
        <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
          ·
        </Text>
        <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.foreground }}>
          {expanded ? UPDATE_FOLD_COLLAPSE_LABEL : UPDATE_FOLD_EXPAND_LABEL}
        </Text>
      </Pressable>
      {expanded ? children : null}
    </View>
  );
}

/**
 * The lines of one or more automatic rows (`systemLines`), as the web
 * `SystemLines`: one line alone, or one "N updates · View" row over two or
 * more lines.
 */
export function SystemLines({ rows }: { rows: ReadonlyArray<LineMessage> }) {
  const lines = systemLines(rows);
  const [only] = lines;
  if (lines.length === 1 && only) return <SystemLineView line={only} />;
  return (
    <FoldedLines label={updateFoldLabel(lines.length)}>
      {lines.map((line) => (
        <SystemLineView key={systemLineKey(line)} line={line} />
      ))}
    </FoldedLines>
  );
}

function SystemLineView({ line }: { line: SystemLine<LineMessage> }) {
  if (line.kind === "conversation") return <TaskConversationLine row={line.rows[0]} opener={line.opener} />;
  if (line.kind === "projectUpdate" && line.reply) {
    return <ProjectUpdateLine update={line.update.content} reply={line.reply.content} />;
  }
  const row = line.kind === "single" ? line.row : line.update;
  return <SentMessageLine label={systemMessageLabel(row)} content={row.content} sender={systemMessageSender(row)} />;
}

function TaskConversationLine({ row, opener }: { row: LineMessage; opener: ConversationOpener }) {
  const taskId = row.sentToTask?.taskId ?? row.coordinatorLink?.taskId;
  const task = useQuery(
    api.projects.coordinatorExchangeTask,
    taskId === undefined || opener === "fromCoordinator" ? "skip" : { taskId },
  );
  const name = opener === "fromCoordinator" ? COORDINATOR_SENDER_NAME : task ? coordinatorExchangeTaskLabel(task) : undefined;
  if (taskId === undefined || name === undefined) return null;
  const prefix = conversationLinePrefix(opener);
  return (
    <SystemMessageLine
      title={`${prefix} ${name}`}
      viewLabel={VIEW_CONVERSATION_LABEL}
      body={<CoordinatorExchangeMessages taskId={taskId} />}
    >
      <SystemMessageLabel fixed>{prefix}</SystemMessageLabel>
      {opener === "fromCoordinator" ? <IconEva title="Eva" size={14} /> : null}
      <SystemMessageLabel strong>{name}</SystemMessageLabel>
    </SystemMessageLine>
  );
}

function ProjectUpdateLine({ update, reply }: { update: string; reply: string }) {
  return (
    <SystemMessageLine
      title={PROJECT_UPDATE_LABEL}
      viewLabel={VIEW_UPDATE_LABEL}
      body={
        <View className="gap-3">
          <ViewedMessage sender={{ kind: "other" }}>
            <Markdown>{update}</Markdown>
          </ViewedMessage>
          <ViewedMessage sender={{ kind: "eva" }}>
            <Markdown>{reply}</Markdown>
          </ViewedMessage>
        </View>
      }
    >
      <SystemMessageLabel fixed>{PROJECT_UPDATE_LABEL}</SystemMessageLabel>
    </SystemMessageLine>
  );
}

/**
 * "#83 Fix lint · <latest status> · View", as the web `TaskThreadLine`: every
 * automatic row about one task. The name opens the task; "View" shows the
 * rows below as a short conversation, oldest first.
 */
export function TaskThreadLine({ thread }: { thread: TaskThread<LineMessage> }) {
  const theme = EVA_THEME[useScheme()];
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const taskId = taskThreadTaskId(thread);
  const tasks = useQuery(api.projects.coordinatorExchangeTasks, taskId === undefined ? "skip" : { taskIds: [taskId] });
  const task = tasks?.[0];
  if (!task) return null;
  const name = coordinatorExchangeTaskLabel(task);
  const status = taskThreadStatus(thread);
  return (
    <View className="items-center gap-1">
      <View className="max-w-full flex-row items-center gap-1.5 self-center px-2 py-1">
        <Pressable
          accessibilityRole="link"
          hitSlop={8}
          className="shrink"
          style={{ maxWidth: "50%" }}
          onPress={() => router.push({ pathname: "/chat/[target]", params: { target: task._id } })}
        >
          <SystemMessageLabel strong>{name}</SystemMessageLabel>
        </Pressable>
        {status ? (
          <>
            <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
              ·
            </Text>
            <SystemMessageLabel>{status}</SystemMessageLabel>
          </>
        ) : null}
        <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
          ·
        </Text>
        <Pressable
          onPress={() => setExpanded(!expanded)}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          hitSlop={8}
          className="shrink-0"
        >
          <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.foreground }}>
            {expanded ? UPDATE_FOLD_COLLAPSE_LABEL : UPDATE_FOLD_EXPAND_LABEL}
          </Text>
        </Pressable>
      </View>
      {expanded ? (
        <View className="w-full gap-3">
          {taskThreadEntries(thread, name).map((entry) => (
            <ViewedMessage key={entry.id} sender={entry.sender} at={entry.at}>
              <Markdown>{entry.content}</Markdown>
            </ViewedMessage>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * The screenshots and recordings tasks shared on these rows, as the web
 * `ForwardedTaskMedia`: under a link to the task only when the rows show as
 * more than one line.
 */
export function ForwardedTaskMedia({ messages }: { messages: ReadonlyArray<LineMessage & { media?: ResolvedMediaEntry[] }> }) {
  const theme = EVA_THEME[useScheme()];
  const router = useRouter();
  const shared = forwardedTaskMedia(messages);
  const namesTask = forwardedMediaNamesTask(messages);
  const taskIds = [...new Set(shared.map((row) => row.taskId))];
  const tasks = useQuery(api.projects.coordinatorExchangeTasks, namesTask && taskIds.length > 0 ? { taskIds } : "skip");
  if (shared.length === 0 || (namesTask && tasks === undefined)) return null;
  const taskById = new Map((tasks ?? []).map((task) => [task._id, task]));
  return shared.map((row) => {
    const task = namesTask ? taskById.get(row.taskId) : undefined;
    return (
      <View key={row.messageId} className="gap-1">
        {task ? (
          <Pressable
            accessibilityRole="link"
            hitSlop={8}
            className="max-w-full self-start"
            onPress={() => router.push({ pathname: "/chat/[target]", params: { target: task._id } })}
          >
            <Text numberOfLines={1} className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
              {coordinatorExchangeTaskLabel(task)}
            </Text>
          </Pressable>
        ) : null}
        <AgentMedia entries={row.media} />
      </View>
    );
  });
}

/**
 * The files forwarded with these rows, as the web `ForwardedAttachments`:
 * centered under their line as the thumbs and chips of a person's upload.
 */
export function ForwardedAttachments({ messages }: { messages: ReadonlyArray<LineMessage & { attachments?: ResolvedMediaEntry[] }> }) {
  return forwardedAttachments(messages).map((row) => (
    <View key={row.messageId} className="items-center">
      <UserAttachments attachments={row.attachments} />
    </View>
  ));
}
