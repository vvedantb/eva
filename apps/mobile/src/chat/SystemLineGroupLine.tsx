import { api } from "@eva/backend";
import { isEvaMessage, systemMessageLabel, type ResolvedMediaEntry } from "@eva/shared";
import {
  coordinatorExchangeTaskLabel,
  forwardedTaskMedia,
  MESSAGED_LABEL,
  OPEN_TASK_LABEL,
  SYSTEM_LINE_COLLAPSE_LABEL,
  SYSTEM_LINE_EXPAND_LABEL,
  systemLineLabel,
  systemLineTaskId,
  systemLineTaskIds,
  taskChipText,
  type CoordinatorExchangeTask,
  type SystemLineGroup,
} from "@eva/shared/coordinatorExchange";
import { EVA_THEME } from "@eva/shared/evaTheme";
import type { Doc, Id } from "@eva/backend";
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { CoordinatorMessageLine } from "@/chat/CoordinatorMessageLine";
import { AgentMedia } from "@/chat/media/AgentMedia";
import { EvaMessage, SentMessageLine, SystemMessageLabel } from "@/chat/SystemMessageLine";
import { useScheme } from "@/ui/theme";

type LineMessage = Pick<
  Doc<"messages">,
  "role" | "content" | "sentToTask" | "coordinatorLink" | "orchestratorNotification" | "systemSender"
> & { _id: string };

type LineTask = CoordinatorExchangeTask & { _id: Id<"agentTasks"> };

/**
 * One centered line for a run of coordinator ↔ task rows, as the web
 * `SystemLineGroupLine`: "Messaged [chips] #20, #22" (tap: a sheet with each
 * task, the text sent and a link) or "Messages from #21, #22 · View" (tap:
 * each message's own line below).
 */
export function SystemLineGroupLine({ group }: { group: SystemLineGroup<LineMessage> }) {
  const taskIds = systemLineTaskIds(group.messages);
  const tasks = useQuery(api.projects.coordinatorExchangeTasks, taskIds.length > 0 ? { taskIds } : "skip");
  if (taskIds.length > 0 && tasks === undefined) return null;
  const lineTasks = tasks ?? [];
  return group.kind === "toTasks" ? (
    <MessagedLine messages={group.messages} tasks={lineTasks} />
  ) : (
    <MessagesFromLine messages={group.messages} tasks={lineTasks} />
  );
}

function MessagedLine({ messages, tasks }: { messages: LineMessage[]; tasks: LineTask[] }) {
  const theme = EVA_THEME[useScheme()];
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const label = systemLineLabel("toTasks", tasks);
  const taskById = new Map(tasks.map((task) => [task._id, task]));
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${MESSAGED_LABEL} ${label}`}
        hitSlop={8}
        className="max-w-full flex-row items-center gap-1.5 self-center px-2 py-1"
      >
        <SystemMessageLabel>{MESSAGED_LABEL}</SystemMessageLabel>
        <View className="flex-row items-center">
          {tasks.slice(0, 3).map((task, index) => (
            <View
              key={task._id}
              className="h-4 min-w-4 items-center justify-center rounded-full px-1"
              style={{
                backgroundColor: theme.secondary,
                borderColor: theme.background,
                borderWidth: 1.5,
                marginLeft: index === 0 ? 0 : -4,
              }}
            >
              <Text className="font-mono text-[10px]" style={{ color: theme.mutedForeground }}>
                {taskChipText(task)}
              </Text>
            </View>
          ))}
        </View>
        <SystemMessageLabel strong>{label}</SystemMessageLabel>
      </Pressable>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="gap-3 px-3">
          <SheetHeader>
            <SheetTitle>{`${MESSAGED_LABEL} ${label}`}</SheetTitle>
          </SheetHeader>
          <SheetBody>
            {open ? (
              <View className="gap-4 pb-2">
                {messages.map((message) => {
                  const taskId = systemLineTaskId(message);
                  const task = taskId === undefined ? undefined : taskById.get(taskId);
                  return (
                    <View key={message._id} className="gap-1">
                      <View className="flex-row items-center gap-2">
                        <Text numberOfLines={1} className="font-instrument-sans-medium flex-1 text-sm" style={{ color: theme.foreground }}>
                          {task ? coordinatorExchangeTaskLabel(task) : ""}
                        </Text>
                        {task ? (
                          <Pressable
                            accessibilityRole="link"
                            hitSlop={8}
                            onPress={() => {
                              setOpen(false);
                              router.push({ pathname: "/chat/[target]", params: { target: task._id } });
                            }}
                          >
                            <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.mutedForeground }}>
                              {OPEN_TASK_LABEL}
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                      <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
                        {message.content}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </SheetBody>
        </SheetContent>
      </Sheet>
    </>
  );
}

function MessagesFromLine({ messages, tasks }: { messages: LineMessage[]; tasks: LineTask[] }) {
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
        <SystemMessageLabel>{systemLineLabel("fromTasks", tasks)}</SystemMessageLabel>
        <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
          ·
        </Text>
        <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.foreground }}>
          {expanded ? SYSTEM_LINE_COLLAPSE_LABEL : SYSTEM_LINE_EXPAND_LABEL}
        </Text>
      </Pressable>
      {expanded ? messages.map((message) => <SystemSentLine key={message._id} message={message} />) : null}
    </View>
  );
}

/** The line of one system-sent row: "Message from …" or its sender label. */
export function SystemSentLine({ message }: { message: LineMessage }) {
  if (isEvaMessage(message)) return <EvaMessage content={message.content} />;
  return message.coordinatorLink ? (
    <CoordinatorMessageLine link={message.coordinatorLink} />
  ) : (
    <SentMessageLine label={systemMessageLabel(message)} content={message.content} />
  );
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
