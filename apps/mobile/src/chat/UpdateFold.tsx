import { api } from "@eva/backend";
import {
  conversationLinePrefix,
  forwardedAttachments,
  systemLineKey,
  systemLines,
  systemMessageLabel,
  systemMessageSender,
  taskThreadEntries,
  taskThreadPrefix,
  taskThreadTaskId,
  UPDATE_FOLD_COLLAPSE_LABEL,
  UPDATE_FOLD_EXPAND_LABEL,
  updateFoldLabel,
  VIEW_CONVERSATION_LABEL,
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
  "role" | "content" | "sentToTask" | "coordinatorLink" | "orchestratorNotification" | "systemSender"
> & { _id: string; timestamp?: number };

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
  return <SentMessageLine label={systemMessageLabel(line.row)} content={line.row.content} sender={systemMessageSender(line.row)} />;
}

function TaskConversationLine({ row, opener }: { row: LineMessage; opener: ConversationOpener }) {
  const sessionId = row.sentToTask?.sessionId ?? row.coordinatorLink?.sessionId;
  const task = useQuery(
    api.projects.coordinatorExchangeTask,
    sessionId === undefined || opener === "fromCoordinator" ? "skip" : { sessionId },
  );
  const name = opener === "fromCoordinator" ? COORDINATOR_SENDER_NAME : task ? coordinatorExchangeTaskLabel(task) : undefined;
  if (sessionId === undefined || name === undefined) return null;
  const prefix = conversationLinePrefix(opener);
  return (
    <SystemMessageLine
      title={`${prefix} ${name}`}
      viewLabel={VIEW_CONVERSATION_LABEL}
      body={<CoordinatorExchangeMessages sessionId={sessionId} />}
    >
      <SystemMessageLabel fixed>{prefix}</SystemMessageLabel>
      {opener === "fromCoordinator" ? <IconEva title="Eva" size={14} /> : null}
      <SystemMessageLabel strong>{name}</SystemMessageLabel>
    </SystemMessageLine>
  );
}

/**
 * "Messaged #83 Fix lint · View", as the web `TaskThreadLine`: every
 * automatic row about one task. "View" opens the rows in a sheet as a short
 * conversation, oldest first; the sheet title opens the task.
 */
export function TaskThreadLine({ thread }: { thread: TaskThread<LineMessage> }) {
  const theme = EVA_THEME[useScheme()];
  const router = useRouter();
  const sessionId = taskThreadTaskId(thread);
  const tasks = useQuery(api.projects.coordinatorExchangeTasks, sessionId === undefined ? "skip" : { sessionIds: [sessionId] });
  const task = tasks?.[0];
  if (!task) return null;
  const name = coordinatorExchangeTaskLabel(task);
  const prefix = taskThreadPrefix(thread);
  const openTask = () => router.push({ pathname: "/chat/[target]", params: { target: task._id } });
  return (
    <SystemMessageLine
      title={name}
      heading={
        <Text onPress={openTask} accessibilityRole="link" className="font-instrument-sans-medium text-base" style={{ color: theme.foreground }}>
          {name}
        </Text>
      }
      viewLabel={UPDATE_FOLD_EXPAND_LABEL}
      body={
        <View className="w-full gap-3">
          {taskThreadEntries(thread, name).map((entry) => (
            <ViewedMessage key={entry.id} sender={entry.sender} at={entry.at} content={entry.content} />
          ))}
        </View>
      }
    >
      <SystemMessageLabel fixed>{prefix}</SystemMessageLabel>
      <SystemMessageLabel strong>{name}</SystemMessageLabel>
    </SystemMessageLine>
  );
}

export function ForwardedTaskMedia({ messages }: { messages: ReadonlyArray<LineMessage & { media?: ResolvedMediaEntry[] }> }) {
  const theme = EVA_THEME[useScheme()];
  const router = useRouter();
  const shared = forwardedTaskMedia(messages);
  const namesTask = forwardedMediaNamesTask(messages);
  const sessionIds = [...new Set(shared.map((row) => row.sessionId))];
  const tasks = useQuery(api.projects.coordinatorExchangeTasks, namesTask && sessionIds.length > 0 ? { sessionIds } : "skip");
  if (shared.length === 0 || (namesTask && tasks === undefined)) return null;
  const taskById = new Map((tasks ?? []).map((task) => [task._id, task]));
  return shared.map((row) => {
    const task = namesTask ? taskById.get(row.sessionId) : undefined;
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

export function ForwardedAttachments({ messages }: { messages: ReadonlyArray<LineMessage & { attachments?: ResolvedMediaEntry[] }> }) {
  return forwardedAttachments(messages).map((row) => (
    <View key={row.messageId} className="items-center">
      <UserAttachments attachments={row.attachments} />
    </View>
  ));
}
