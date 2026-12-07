import { Fragment } from "react";
import type { Id } from "@eva/backend";
import {
  PROJECT_CHAT_MESSAGED_LABEL,
  projectChatMessagedTasks,
  projectChatTaskCard,
} from "@eva/shared/projectView";
import { ListRow } from "@vvedantb/ui";
import { SystemLine, SystemLineLink } from "@/lib/components/chat/SystemMessageLine";
import { projectTaskDisplayStatusConfig } from "./ProjectPhaseBadge";
import { useProjectTaskStatus } from "./useProjectStatus";

/** What a coordinator chat needs to draw its task cards (`ChatBody`). */
export interface ProjectChatTaskCards {
  projectId: Id<"projects">;
  repoId: Id<"githubRepos">;
  onOpenTask: (taskNumId: number) => void;
}

/**
 * A task Eva created or started in this turn, under her reply: the Tasks
 * list's status icon, "#N title" and the task's stage. It reads the
 * project's task list, so the stage stays live. A click opens the task's chat
 * tab. A task the reader cannot open, or no longer in the list, shows nothing.
 */
export function ProjectChatTaskCard({
  taskId,
  projectId,
  repoId,
  onOpenTask,
}: {
  taskId: Id<"agentTasks">;
  projectId: Id<"projects">;
  repoId: Id<"githubRepos">;
  onOpenTask: (taskNumId: number) => void;
}) {
  const { tasks, failedTaskIds } = useProjectTaskStatus(projectId, repoId);
  const card = projectChatTaskCard(tasks ?? [], taskId, failedTaskIds);
  if (card === null) return null;
  const config = projectTaskDisplayStatusConfig[card.view.displayStatus];
  const StatusIcon = config.icon;
  return (
    <ListRow
      onClick={() => onOpenTask(card.numId)}
      aria-label={`#${card.numId} ${card.title}, ${card.stageLabel}`}
      className="bg-surface-secondary/60"
      contentClassName="flex min-w-0 items-center gap-2 px-2.5 py-1.5 text-2sm"
      data-testid="chat-task-card"
    >
      <StatusIcon size={14} className={`shrink-0 ${config.text}`} aria-hidden />
      <span className="shrink-0 tabular-nums text-muted-foreground">
        #{card.numId}
      </span>
      <span className="min-w-0 flex-1 truncate font-medium text-foreground">
        {card.title}
      </span>
      <span className="shrink-0 text-xs text-muted-foreground">
        {card.stageLabel}
      </span>
    </ListRow>
  );
}

/**
 * The tasks Eva only messaged in this turn, as one system line under her
 * reply: "Messaged #641, #643". Each number opens that task's chat tab.
 */
export function ProjectChatMessagedLine({
  taskIds,
  projectId,
  repoId,
  onOpenTask,
}: {
  taskIds: readonly Id<"agentTasks">[];
  projectId: Id<"projects">;
  repoId: Id<"githubRepos">;
  onOpenTask: (taskNumId: number) => void;
}) {
  const { tasks } = useProjectTaskStatus(projectId, repoId);
  const messaged = projectChatMessagedTasks(tasks ?? [], taskIds);
  if (messaged.length === 0) return null;
  return (
    <SystemLine>
      <span>{PROJECT_CHAT_MESSAGED_LABEL}</span>
      <span className="flex min-w-0 flex-wrap items-center tabular-nums">
        {messaged.map((task, index) => (
          <Fragment key={task.taskId}>
            {index > 0 ? <span className="pr-1">,</span> : null}
            <SystemLineLink
              onClick={() => onOpenTask(task.numId)}
              ariaLabel={`Open task #${task.numId}`}
            >
              #{task.numId}
            </SystemLineLink>
          </Fragment>
        ))}
      </span>
    </SystemLine>
  );
}
