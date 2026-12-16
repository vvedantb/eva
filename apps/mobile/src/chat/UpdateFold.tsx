import { api } from "@eva/backend";
import {
  systemMessageSender,
  systemMessageLabel,
  UPDATE_FOLD_COLLAPSE_LABEL,
  UPDATE_FOLD_EXPAND_LABEL,
  updateFoldLabel,
  type ResolvedMediaEntry,
  type ViewedMessageSender,
} from "@eva/shared";
import {
  coordinatorExchangeTaskLabel,
  forwardedTaskMedia,
  messagedLineLabel,
} from "@eva/shared/coordinatorExchange";
import { EVA_THEME } from "@eva/shared/evaTheme";
import type { Doc, Id } from "@eva/backend";
import { useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { CoordinatorMessageLine } from "@/chat/CoordinatorMessageLine";
import { AgentMedia } from "@/chat/media/AgentMedia";
import { SentMessageLine, SystemMessageLabel } from "@/chat/SystemMessageLine";
import { useScheme } from "@/ui/theme";

type LineMessage = Pick<
  Doc<"messages">,
  "role" | "content" | "sentToTask" | "coordinatorLink" | "orchestratorNotification" | "systemSender" | "quietReply"
> & { _id: string };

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

/** One "5 updates · View" row for a run of automatic lines, as the web `UpdateFoldLine`. */
export function UpdateFoldLine({ messages }: { messages: ReadonlyArray<LineMessage> }) {
  return (
    <FoldedLines label={updateFoldLabel(messages.length)}>
      {messages.map((message) => (
        <SystemSentLine key={message._id} message={message} />
      ))}
    </FoldedLines>
  );
}

/** The line of one automatic row: "Messaged …", "Message from …" or its sender label. */
export function SystemSentLine({ message }: { message: LineMessage }) {
  const sender = systemMessageSender(message);
  if (message.sentToTask) {
    return <SentToTaskLine taskId={message.sentToTask.taskId} content={message.content} sender={sender} />;
  }
  return message.coordinatorLink ? (
    <CoordinatorMessageLine link={message.coordinatorLink} />
  ) : (
    <SentMessageLine label={systemMessageLabel(message)} content={message.content} sender={sender} />
  );
}

function SentToTaskLine({ taskId, content, sender }: { taskId: Id<"agentTasks">; content: string; sender: ViewedMessageSender }) {
  const task = useQuery(api.projects.coordinatorExchangeTask, { taskId });
  if (!task) return null;
  return <SentMessageLine label={messagedLineLabel(task)} content={content} sender={sender} />;
}

/**
 * The screenshots and recordings tasks shared on these rows, each under a
 * link to its task, as the web `ForwardedTaskMedia`.
 */
export function ForwardedTaskMedia({ messages }: { messages: ReadonlyArray<LineMessage & { media?: ResolvedMediaEntry[] }> }) {
  const theme = EVA_THEME[useScheme()];
  const router = useRouter();
  const shared = forwardedTaskMedia(messages);
  const taskIds = [...new Set(shared.map((row) => row.taskId))];
  const tasks = useQuery(api.projects.coordinatorExchangeTasks, taskIds.length > 0 ? { taskIds } : "skip");
  if (shared.length === 0 || tasks === undefined) return null;
  const taskById = new Map(tasks.map((task) => [task._id, task]));
  return shared.map((row) => {
    const task = taskById.get(row.taskId);
    return (
      <View key={row.messageId} className="gap-1">
        {task ? (
          <Pressable
            accessibilityRole="link"
            hitSlop={8}
            className="self-start"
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
