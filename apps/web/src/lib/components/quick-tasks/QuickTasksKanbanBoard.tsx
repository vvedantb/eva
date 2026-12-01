import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, taskScheduledAt } from "@eva/backend";
import type { Id } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { KanbanBoard } from "@/lib/components/kanban/KanbanBoard";
import { QuickTaskCard } from "./QuickTaskCard";
import type { SelectionToggleOptions } from "./selectionRange";
import { RunAllDialog } from "./RunAllDialog";
import { Button, Spinner, ConfirmSkipHint, skipConfirmTitle } from "@vvedantb/ui";
import { IconPlayerPlay } from "@tabler/icons-react";
import type { TaskPlacement } from "@/lib/components/quick-tasks/taskPlacement";
import { usePerAppRows } from "@/lib/hooks/usePerAppQueries";
import {
  useQuickTaskFilters,
  useQuickTaskTodoDrafts,
  type QuickTask as Task,
  type QuickTaskColumns,
} from "@/routes/_repo/$owner/$repo/quick-tasks/_utils";
import { ColumnLoadingMore } from "./ColumnLoadingMore";
import { QuickTaskDraftRow } from "./QuickTaskDraftRow";
import { useQuickTaskBoardActions } from "./useQuickTaskBoardActions";
import type { DisplayTaskStatus } from "@/lib/components/tasks/TaskStatusBadge";

type Project = FunctionReturnType<typeof api.projects.list>[number];
type TaskStatus = Task["status"];

interface QuickTasksKanbanBoardProps {
  columns: QuickTaskColumns;
  isSelecting: boolean;
  selectedIds: Set<Id<"agentTasks">>;
  onToggleSelect: (
    id: Id<"agentTasks">,
    options?: SelectionToggleOptions<Id<"agentTasks">>,
  ) => void;
  archived?: boolean;
  placement: TaskPlacement;
}

export function QuickTasksKanbanBoard({
  columns,
  isSelecting,
  selectedIds,
  onToggleSelect,
  archived = false,
  placement,
}: QuickTasksKanbanBoardProps) {
  const { repoIds } = placement;
  const groupedCodebases = useQuery(api.githubRepos.listGroupedByCodebase);
  const users = useQuery(api.users.listAll);
  const projects = usePerAppRows<Project>(
    api.projects.list,
    "projects",
    repoIds,
  );
  const [{ statuses }] = useQuickTaskFilters();
  const liveTodoDrafts = useQuickTaskTodoDrafts(repoIds);
  const todoDrafts = archived ? [] : liveTodoDrafts;
  const visibleStatuses = new Set<DisplayTaskStatus>(statuses);

  const tasks = columns.tasks ?? [];
  const {
    currentUserId,
    errorTaskIdSet,
    changeStatus,
    showRunAll,
    isRunningAll,
    requestRunAll,
    runAllDialog,
  } = useQuickTaskBoardActions(tasks, archived);

  const idsByStatus = new Map<TaskStatus, Id<"agentTasks">[]>();
  for (const task of tasks) {
    const column = idsByStatus.get(task.status);
    if (column) {
      column.push(task._id);
    } else {
      idsByStatus.set(task.status, [task._id]);
    }
  }

  if (tasks.length === 0 && todoDrafts.length === 0) {
    return null;
  }

  const handleStatusChange = async (id: string, status: TaskStatus) => {
    const task = tasks.find((t) => t._id === id);
    if (task) await changeStatus(task._id, status);
  };

  return (
    <>
      <KanbanBoard
        scrollKey={placement.scrollKey}
        items={tasks}
        visibleStatuses={visibleStatuses}
        onStatusChange={handleStatusChange}
        fillHeight
        columnCount={columns.count}
        onColumnEndReached={(status) => columns.column(status).loadMore()}
        columnFooter={(status) => (
          <ColumnLoadingMore status={columns.column(status).status} />
        )}
        columnLead={(status) =>
          status === "todo"
            ? todoDrafts.map((draft) => (
                <div key={draft._id} className="pb-1.5">
                  <QuickTaskDraftRow
                    id={draft._id}
                    title={draft.title}
                    description={draft.description}
                  />
                </div>
              ))
            : []
        }
        columnExtra={(status) =>
          status === "todo" && showRunAll && placement.oneAppActions !== false ? (
            <Button
              size="sm"
              title={skipConfirmTitle("Run All")}
              onClick={requestRunAll}
              disabled={isRunningAll}
            >
              {isRunningAll ? (
                <Spinner size="sm" />
              ) : (
                <IconPlayerPlay size={14} />
              )}
              Run All
              <ConfirmSkipHint />
            </Button>
          ) : null
        }
        renderCard={(task) => {
          const card = (
          <QuickTaskCard
            app={placement.appFor?.(task)}
            id={task._id}
            title={task.title}
            description={task.description}
            status={task.status}
            isAgentActive={task.isExecuting}
            hasUnread={task.hasUnread}
            isAwaitingAnswer={task.isAwaitingAnswer}
            archived={archived}
            priority={task.priority}
            numId={task.numId}
            hasError={errorTaskIdSet.has(task._id)}
            sandboxStatus={task.sandboxStatus}
            scheduledAt={taskScheduledAt(task)}
            tags={task.tags}
            createdByUser={users?.find((u) => u._id === task.createdBy)}
            createdAt={task.createdAt}
            href={placement.hrefFor(task)}
            onClick={
              isSelecting
                ? (event) => {
                    event.preventDefault();
                    onToggleSelect(task._id, {
                      range: event.shiftKey,
                      orderedIds: idsByStatus.get(task.status),
                    });
                  }
                : undefined
            }
            groupedCodebases={groupedCodebases ?? undefined}
            isSelecting={isSelecting}
            isSelected={selectedIds.has(task._id)}
            onToggleSelect={(event) =>
              onToggleSelect(task._id, {
                range: event.shiftKey,
                orderedIds: idsByStatus.get(task.status),
              })
            }
            assignedTo={task.assignedTo}
            projectId={task.projectId}
            repoId={task.repoId}
            users={users ?? undefined}
            currentUserId={currentUserId ?? undefined}
            projects={projects ?? undefined}
          />
          );
          return placement.scopeCard ? placement.scopeCard(task, card) : card;
        }}
        renderOverlay={(task) => {
          const card = (
            <QuickTaskCard
              id={task._id}
              title={task.title}
              description={task.description}
              status={task.status}
              isAgentActive={task.isExecuting}
              hasUnread={task.hasUnread}
              isAwaitingAnswer={task.isAwaitingAnswer}
              archived={archived}
              priority={task.priority}
              numId={task.numId}
              hasError={errorTaskIdSet.has(task._id)}
              sandboxStatus={task.sandboxStatus}
              scheduledAt={taskScheduledAt(task)}
              tags={task.tags}
              createdByUser={users?.find((u) => u._id === task.createdBy)}
              createdAt={task.createdAt}
              groupedCodebases={groupedCodebases ?? undefined}
              isSelecting={isSelecting}
              isSelected={selectedIds.has(task._id)}
              assignedTo={task.assignedTo}
              projectId={task.projectId}
              repoId={task.repoId}
              users={users ?? undefined}
              currentUserId={currentUserId ?? undefined}
              projects={projects ?? undefined}
            />
          );
          return placement.scopeCard ? placement.scopeCard(task, card) : card;
        }}
      />
      <RunAllDialog {...runAllDialog} />
    </>
  );
}
