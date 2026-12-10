import { useState, type ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@vvedantb/ui";
import { api } from "@eva/backend";
import { systemMessageLabel } from "@eva/shared";
import {
  coordinatorExchangeTaskLabel,
  forwardedTaskMedia,
  MESSAGED_LABEL,
  OPEN_TASK_LABEL,
  SYSTEM_LINE_COLLAPSE_LABEL,
  SYSTEM_LINE_EXPAND_LABEL,
  systemLineLabel,
  systemLineRowKind,
  systemLineTaskId,
  systemLineTaskIds,
  type CoordinatorExchangeTask,
  type SystemLineGroup,
} from "@eva/shared/coordinatorExchange";
import { AgentMedia } from "@/lib/components/AgentMedia";
import { DynamicLink } from "@/lib/components/DynamicLink";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import type { ChatBodyMessage } from "./chatBodyUtils";
import { useTaskTabLinkClick } from "./ChatTaskLinkContext";
import { CoordinatorMessageLine } from "./CoordinatorMessageLine";
import { SentMessageLine } from "./SystemMessageLine";

type LineTask = CoordinatorExchangeTask & { _id: string; path?: string };

const LINE_CLASS =
  "flex min-w-0 max-w-full items-center gap-1.5 px-1.5 py-0.5 text-xs text-muted-foreground";

/**
 * One centered line for a run of coordinator ↔ task rows
 * (`findSystemLineGroups`): "Messaged #20 Fix login" for the coordinator's
 * sends, "Messages from #21 Add search · 2 project updates · View" for a run
 * that holds reports or wake-up turns.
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
    <MessagedLine group={group} tasks={lineTasks} />
  ) : (
    <UpdatesLine group={group} tasks={lineTasks} />
  );
}

function MessagedLine({
  group,
  tasks,
}: {
  group: SystemLineGroup<ChatBodyMessage>;
  tasks: LineTask[];
}) {
  const { messages } = group;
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
            <span className="min-w-0 truncate font-medium">
              {systemLineLabel(group, tasks)}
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
                      <TaskLink
                        taskId={task._id}
                        path={task.path}
                        className="shrink-0 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                      >
                        {OPEN_TASK_LABEL}
                      </TaskLink>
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

function UpdatesLine({
  group,
  tasks,
}: {
  group: SystemLineGroup<ChatBodyMessage>;
  tasks: LineTask[];
}) {
  const [expanded, setExpanded] = useState(false);
  const taskById = new Map(tasks.map((task) => [task._id, task]));
  return (
    <div className="flex w-full flex-col items-center gap-1">
      <div className={LINE_CLASS}>
        <span className="min-w-0 truncate">
          {systemLineLabel(group, tasks)}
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
        ? group.messages.map((message) => {
            const taskId = systemLineTaskId(message);
            const task =
              taskId === undefined ? undefined : taskById.get(taskId);
            return systemLineRowKind(message) === "toTask" && task ? (
              <SentMessageLine
                key={message._id}
                label={`${MESSAGED_LABEL} ${coordinatorExchangeTaskLabel(task)}`}
                content={message.content}
              />
            ) : (
              <SystemSentLine key={message._id} message={message} />
            );
          })
        : null}
    </div>
  );
}

/** The line of one system-sent row: "Message from …" or its sender label. */
export function SystemSentLine({ message }: { message: ChatBodyMessage }) {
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
          <TaskLink
            taskId={task._id}
            path={task.path}
            className="w-fit max-w-full truncate text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            {coordinatorExchangeTaskLabel(task)}
          </TaskLink>
        ) : null}
        <AgentMedia entries={row.media} />
      </div>
    );
  });
}

/**
 * A link to a task's page; in its project's chat it opens the task's chat tab
 * (`useTaskTabLinkClick`).
 */
function TaskLink({
  taskId,
  path,
  className,
  children,
}: {
  taskId: string;
  path: string;
  className: string;
  children: ReactNode;
}) {
  const openTaskTab = useTaskTabLinkClick(taskId);
  return (
    <DynamicLink
      to={toInternalRepoHref(path)}
      onClick={openTaskTab}
      className={className}
    >
      {children}
    </DynamicLink>
  );
}
