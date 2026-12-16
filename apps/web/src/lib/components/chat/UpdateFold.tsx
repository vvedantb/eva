import { useState, type ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import {
  systemMessageSender,
  systemMessageLabel,
  UPDATE_FOLD_COLLAPSE_LABEL,
  UPDATE_FOLD_EXPAND_LABEL,
  updateFoldLabel,
  type ViewedMessageSender,
} from "@eva/shared";
import {
  coordinatorExchangeTaskLabel,
  forwardedTaskMedia,
  messagedLineLabel,
} from "@eva/shared/coordinatorExchange";
import { AgentMedia } from "@/lib/components/AgentMedia";
import { DynamicLink } from "@/lib/components/DynamicLink";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import type { ChatBodyMessage } from "./chatBodyUtils";
import { useTaskTabLinkClick } from "./ChatTaskLinkContext";
import { CoordinatorMessageLine } from "./CoordinatorMessageLine";
import { SentMessageLine } from "./SystemMessageLine";

/**
 * One centered "<label> · View" line for a run of folded lines. "View" shows
 * `children` below it; "Hide" folds them.
 */
export function FoldedLines({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="flex w-full flex-col items-center gap-1">
      <div className="flex min-w-0 max-w-full items-center gap-1.5 px-1.5 py-0.5 text-xs text-muted-foreground">
        <span className="min-w-0 truncate">{label}</span>
        <span aria-hidden>·</span>
        {/* design-check-ignore-next-line — an inline text link, not a control; Button would force control height */}
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="shrink-0 rounded-control font-medium text-foreground/80 underline-offset-2 transition-colors hover:text-foreground hover:underline"
        >
          {expanded ? UPDATE_FOLD_COLLAPSE_LABEL : UPDATE_FOLD_EXPAND_LABEL}
        </button>
      </div>
      {expanded ? children : null}
    </div>
  );
}

/** One "5 updates · View" row for a run of automatic lines (`findUpdateFolds`). */
export function UpdateFoldLine({ messages }: { messages: ChatBodyMessage[] }) {
  return (
    <FoldedLines label={updateFoldLabel(messages.length)}>
      {messages.map((message) => (
        <SystemSentLine key={message._id} message={message} />
      ))}
    </FoldedLines>
  );
}

/** The line of one automatic row: "Messaged …", "Message from …" or its sender label. */
export function SystemSentLine({ message }: { message: ChatBodyMessage }) {
  const sender = systemMessageSender(message);
  if (message.sentToTask) {
    return (
      <SentToTaskLine
        taskId={message.sentToTask.taskId}
        content={message.content}
        sender={sender}
      />
    );
  }
  return message.coordinatorLink ? (
    <CoordinatorMessageLine link={message.coordinatorLink} />
  ) : (
    <SentMessageLine
      label={systemMessageLabel(message)}
      content={message.content}
      sender={sender}
    />
  );
}

function SentToTaskLine({
  taskId,
  content,
  sender,
}: {
  taskId: NonNullable<ChatBodyMessage["sentToTask"]>["taskId"];
  content: string;
  sender: ViewedMessageSender;
}) {
  const task = useQuery(api.projects.coordinatorExchangeTask, { taskId });
  if (!task) return null;
  return (
    <SentMessageLine
      label={messagedLineLabel(task)}
      content={content}
      sender={sender}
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
