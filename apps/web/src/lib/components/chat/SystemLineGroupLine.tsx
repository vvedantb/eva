import { useState } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@vvedantb/ui";
import { api } from "@eva/backend";
import { isEvaMessage, systemMessageLabel } from "@eva/shared";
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
import { AgentMedia } from "@/lib/components/AgentMedia";
import { DynamicLink } from "@/lib/components/DynamicLink";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import type { ChatBodyMessage } from "./chatBodyUtils";
import { CoordinatorMessageLine } from "./CoordinatorMessageLine";
import { EvaMessage, SentMessageLine } from "./SystemMessageLine";

type LineTask = CoordinatorExchangeTask & { _id: string; path?: string };

const LINE_CLASS =
  "flex min-w-0 max-w-full items-center gap-1.5 px-1.5 py-0.5 text-xs text-muted-foreground";

/**
 * One centered line for a run of coordinator ↔ task rows
 * (`findSystemLineGroups`): "Messaged [chips] #20, #22" for the coordinator's
 * sends, "Messages from #21, #22 · View" for what tasks sent it.
 */
export function SystemLineGroupLine({
  group,
}: {
  group: SystemLineGroup<ChatBodyMessage>;
}) {
  const taskIds = systemLineTaskIds(group.messages);
  const tasks = useQuery(
    api.projects.coordinatorExchangeTasks,
    taskIds.length > 0 ? { taskIds } : "skip",
  );
  if (taskIds.length > 0 && tasks === undefined) return null;
  const lineTasks = tasks ?? [];
  return group.kind === "toTasks" ? (
    <MessagedLine messages={group.messages} tasks={lineTasks} />
  ) : (
    <MessagesFromLine messages={group.messages} tasks={lineTasks} />
  );
}

function MessagedLine({
  messages,
  tasks,
}: {
  messages: ChatBodyMessage[];
  tasks: LineTask[];
}) {
  const [open, setOpen] = useState(false);
  const taskById = new Map(tasks.map((task) => [task._id, task]));
  return (
    <div className="flex w-full justify-center">
      <HoverCard
        open={open}
        onOpenChange={setOpen}
        openDelay={300}
        closeDelay={100}
      >
        <HoverCardTrigger asChild>
          {/* design-check-ignore-next-line — an inline text line, not a control; Button would force control height */}
          <button
            type="button"
            onClick={() => setOpen(!open)}
            className={`${LINE_CLASS} rounded-control transition-colors hover:text-foreground`}
          >
            <span>{MESSAGED_LABEL}</span>
            <TaskChipStack tasks={tasks} />
            <span className="min-w-0 truncate font-medium">
              {systemLineLabel("toTasks", tasks)}
            </span>
          </button>
        </HoverCardTrigger>
        <HoverCardContent side="top" className="w-80 p-0">
          <ul className="flex max-h-80 flex-col overflow-y-auto py-1">
            {messages.map((message) => {
              const taskId = systemLineTaskId(message);
              const task =
                taskId === undefined ? undefined : taskById.get(taskId);
              return (
                <li key={message._id} className="flex flex-col gap-1 px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2 text-xs">
                    <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                      {task ? coordinatorExchangeTaskLabel(task) : null}
                    </span>
                    {task?.path ? (
                      <DynamicLink
                        to={toInternalRepoHref(task.path)}
                        className="shrink-0 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                      >
                        {OPEN_TASK_LABEL}
                      </DynamicLink>
                    ) : null}
                  </div>
                  <p className="line-clamp-4 whitespace-pre-wrap break-words text-xs text-muted-foreground">
                    {message.content}
                  </p>
                </li>
              );
            })}
          </ul>
        </HoverCardContent>
      </HoverCard>
    </div>
  );
}

function TaskChipStack({ tasks }: { tasks: LineTask[] }) {
  return (
    <span className="flex shrink-0 items-center -space-x-1">
      {tasks.slice(0, 3).map((task) => (
        <span
          key={task._id}
          className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-surface-secondary px-1 font-mono text-2xs tabular-nums text-muted-foreground ring-2 ring-background"
        >
          {taskChipText(task)}
        </span>
      ))}
    </span>
  );
}

function MessagesFromLine({
  messages,
  tasks,
}: {
  messages: ChatBodyMessage[];
  tasks: LineTask[];
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="flex w-full flex-col items-center gap-1">
      <div className={LINE_CLASS}>
        <span className="min-w-0 truncate">
          {systemLineLabel("fromTasks", tasks)}
        </span>
        <span aria-hidden>·</span>
        {/* design-check-ignore-next-line — an inline text link, not a control; Button would force control height */}
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="shrink-0 rounded-control font-medium text-foreground/80 underline-offset-2 transition-colors hover:text-foreground hover:underline"
        >
          {expanded ? SYSTEM_LINE_COLLAPSE_LABEL : SYSTEM_LINE_EXPAND_LABEL}
        </button>
      </div>
      {expanded
        ? messages.map((message) => (
            <SystemSentLine key={message._id} message={message} />
          ))
        : null}
    </div>
  );
}

/** The line of one system-sent row: "Message from …" or its sender label. */
export function SystemSentLine({ message }: { message: ChatBodyMessage }) {
  if (isEvaMessage(message)) return <EvaMessage content={message.content} />;
  return message.coordinatorLink ? (
    <CoordinatorMessageLine link={message.coordinatorLink} />
  ) : (
    <SentMessageLine
      label={systemMessageLabel(message)}
      content={message.content}
    />
  );
}

/**
 * The screenshots and recordings tasks shared on these rows, each under a
 * link to its task, in the renderer a task's own reply uses.
 */
export function ForwardedTaskMedia({
  messages,
}: {
  messages: ChatBodyMessage[];
}) {
  const shared = forwardedTaskMedia(messages);
  const taskIds = [...new Set(shared.map((row) => row.taskId))];
  const tasks = useQuery(
    api.projects.coordinatorExchangeTasks,
    taskIds.length > 0 ? { taskIds } : "skip",
  );
  if (shared.length === 0 || tasks === undefined) return null;
  const taskById = new Map(tasks.map((task) => [task._id, task]));
  return shared.map((row) => {
    const task = taskById.get(row.taskId);
    return (
      <div key={row.messageId} className="flex w-full flex-col gap-2 px-1">
        {task?.path ? (
          <DynamicLink
            to={toInternalRepoHref(task.path)}
            className="w-fit max-w-full truncate text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            {coordinatorExchangeTaskLabel(task)}
          </DynamicLink>
        ) : null}
        <AgentMedia entries={row.media} />
      </div>
    );
  });
}
