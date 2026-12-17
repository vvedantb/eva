import { useState, type ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { IconEva } from "@vvedantb/ui/brand";
import { api } from "@eva/backend";
import {
  conversationLinePrefix,
  forwardedAttachments,
  PROJECT_UPDATE_LABEL,
  projectUpdateEntries,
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
  type ProjectUpdate,
  type SystemLine,
  type TaskThread,
} from "@eva/shared";
import {
  COORDINATOR_SENDER_NAME,
  coordinatorExchangeTaskLabel,
  forwardedMediaNamesTask,
  forwardedTaskMedia,
} from "@eva/shared/coordinatorExchange";
import { AgentMedia } from "@/lib/components/AgentMedia";
import { DynamicLink } from "@/lib/components/DynamicLink";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import type { ChatBodyMessage } from "./chatBodyUtils";
import { useTaskTabLinkClick } from "./ChatTaskLinkContext";
import { ViewedMessage } from "./MessageBubble";
import { UserMessageAttachments } from "./UserMessageAttachments";
import { SentMessageLine, SystemMessageLine } from "./SystemMessageLine";
import { CoordinatorExchangeMessages } from "./_components/CoordinatorExchangeMessages";

/**
 * One centered "<label> · View" line for a run of folded lines. "View" shows
 * `children` below it; "Hide" folds them.
 */
export function FoldedLines({
  label,
  children,
}: {
  label: ReactNode;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="flex w-full flex-col items-center gap-1">
      <div className="flex min-w-0 max-w-full items-center gap-1.5 px-1.5 py-0.5 text-xs text-muted-foreground">
        {typeof label === "string" ? (
          <span className="min-w-0 truncate">{label}</span>
        ) : (
          label
        )}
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

/**
 * The lines of one or more automatic rows (`systemLines`): one line alone, or
 * one "N updates · View" row over two or more lines.
 */
export function SystemLines({ rows }: { rows: ChatBodyMessage[] }) {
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

function SystemLineView({ line }: { line: SystemLine<ChatBodyMessage> }) {
  if (line.kind === "conversation") {
    return <TaskConversationLine row={line.rows[0]} opener={line.opener} />;
  }
  if (line.kind === "projectUpdate") {
    return <ProjectUpdateLine updates={line.updates} />;
  }
  return (
    <SentMessageLine
      label={systemMessageLabel(line.row)}
      content={line.row.content}
      sender={systemMessageSender(line.row)}
    />
  );
}

function TaskConversationLine({
  row,
  opener,
}: {
  row: ChatBodyMessage;
  opener: ConversationOpener;
}) {
  const taskId = row.sentToTask?.taskId ?? row.coordinatorLink?.taskId;
  const task = useQuery(
    api.projects.coordinatorExchangeTask,
    taskId === undefined || opener === "fromCoordinator" ? "skip" : { taskId },
  );
  const name =
    opener === "fromCoordinator"
      ? COORDINATOR_SENDER_NAME
      : task
        ? coordinatorExchangeTaskLabel(task)
        : undefined;
  if (taskId === undefined || name === undefined) return null;
  return (
    <ConversationLine
      opener={opener}
      name={name}
      conversation={<CoordinatorExchangeMessages taskId={taskId} />}
    />
  );
}

/**
 * "Messaged #83 Fix lint · View conversation": one line for a run of
 * messages between Eva and one task. The label never wraps; the name
 * truncates. "View conversation" opens `conversation` in a dialog.
 */
export function ConversationLine({
  opener,
  name,
  conversation,
}: {
  opener: ConversationOpener;
  name: string;
  conversation: ReactNode;
}) {
  const prefix = conversationLinePrefix(opener);
  return (
    <SystemMessageLine
      title={`${prefix} ${name}`}
      body={conversation}
      viewLabel={VIEW_CONVERSATION_LABEL}
    >
      <span className="shrink-0 whitespace-nowrap">{prefix}</span>
      {opener === "fromCoordinator" ? (
        <span className="flex shrink-0">
          <IconEva title="Eva" size={14} />
        </span>
      ) : null}
      <span className="min-w-0 truncate font-medium">{name}</span>
    </SystemMessageLine>
  );
}

/**
 * "Project update · View": back-to-back automatic wakes. "View" opens each
 * update in time order: its event lines, then Eva's quiet reply. The wake's
 * coordinator instructions never show.
 */
export function ProjectUpdateLine({
  updates,
}: {
  updates: ReadonlyArray<
    ProjectUpdate<{ _id: string; content: string }>
  >;
}) {
  return (
    <SystemMessageLine
      title={PROJECT_UPDATE_LABEL}
      viewLabel={VIEW_UPDATE_LABEL}
      body={
        <div className="flex w-full flex-col gap-3">
          {projectUpdateEntries(updates).map((entry) =>
            entry.kind === "event" ? (
              <p
                key={entry.id}
                className="px-1.5 text-center text-xs text-muted-foreground"
              >
                {entry.text}
              </p>
            ) : (
              <ViewedMessage
                key={entry.id}
                sender={{ kind: "eva" }}
                content={entry.content}
              />
            ),
          )}
        </div>
      }
    >
      <span className="shrink-0 whitespace-nowrap">{PROJECT_UPDATE_LABEL}</span>
    </SystemMessageLine>
  );
}

/**
 * "#83 Fix lint · <latest status> · View": every automatic row about one
 * task (`TaskThread`). The name links to the task; "View" opens the rows in a
 * dialog as a short conversation, oldest first. The chat stays compact.
 */
export function TaskThreadLine({
  thread,
}: {
  thread: TaskThread<ChatBodyMessage>;
}) {
  const taskId = taskThreadTaskId(thread);
  const tasks = useQuery(
    api.projects.coordinatorExchangeTasks,
    taskId === undefined ? "skip" : { taskIds: [taskId] },
  );
  const task = tasks?.[0];
  if (!task) return null;
  const name = coordinatorExchangeTaskLabel(task);
  const status = taskThreadStatus(thread);
  return (
    <SystemMessageLine
      title={name}
      heading={
        task.path ? (
          <TaskLink
            taskId={task._id}
            path={task.path}
            className="underline-offset-2 hover:underline"
          >
            {name}
          </TaskLink>
        ) : (
          name
        )
      }
      viewLabel={UPDATE_FOLD_EXPAND_LABEL}
      body={
        <div className="flex w-full flex-col gap-3">
          {taskThreadEntries(thread, name).map((entry) => (
            <ViewedMessage
              key={entry.id}
              sender={entry.sender}
              at={entry.at}
              content={entry.content}
            />
          ))}
        </div>
      }
    >
      {task.path ? (
        <TaskLink
          taskId={task._id}
          path={task.path}
          className="min-w-0 max-w-[50%] shrink-0 truncate font-medium text-foreground/80 underline-offset-2 hover:text-foreground hover:underline"
        >
          {name}
        </TaskLink>
      ) : (
        <span className="min-w-0 max-w-[50%] shrink-0 truncate font-medium">
          {name}
        </span>
      )}
      {status ? (
        <>
          <span aria-hidden>·</span>
          <span className="min-w-0 truncate">{status}</span>
        </>
      ) : null}
    </SystemMessageLine>
  );
}

/**
 * The screenshots and recordings tasks shared on these rows, in the renderer
 * a task's own reply uses. Each sits under a link to its task only when the
 * rows show as more than one line (`forwardedMediaNamesTask`).
 */
export function ForwardedTaskMedia({
  messages,
}: {
  messages: ChatBodyMessage[];
}) {
  const shared = forwardedTaskMedia(messages);
  const namesTask = forwardedMediaNamesTask(messages);
  const taskIds = [...new Set(shared.map((row) => row.taskId))];
  const tasks = useQuery(
    api.projects.coordinatorExchangeTasks,
    namesTask && taskIds.length > 0 ? { taskIds } : "skip",
  );
  if (shared.length === 0 || (namesTask && tasks === undefined)) return null;
  const taskById = new Map((tasks ?? []).map((task) => [task._id, task]));
  return shared.map((row) => {
    const task = namesTask ? taskById.get(row.taskId) : undefined;
    return (
      <div
        key={row.messageId}
        className="flex w-full min-w-0 flex-col gap-2 px-1"
      >
        {task?.path ? (
          <TaskLink
            taskId={task._id}
            path={task.path}
            className="block w-fit max-w-full truncate text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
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
 * The files forwarded with these rows (`forwardedAttachments`), centered
 * under their line as the thumbs and chips of a person's upload.
 */
export function ForwardedAttachments({
  messages,
}: {
  messages: ChatBodyMessage[];
}) {
  return forwardedAttachments(messages).map((row) => (
    <UserMessageAttachments
      key={row.messageId}
      attachments={row.attachments}
      className="mb-0 justify-center"
    />
  ));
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
