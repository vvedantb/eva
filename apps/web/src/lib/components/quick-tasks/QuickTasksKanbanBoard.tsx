import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, taskScheduledAt } from "@eva/backend";
import {
  boardColumn,
  firstNameFromUser,
  groupByReviewer,
  needsYouHint,
  reviewGroupLabel,
  workCreatedAt,
  type BoardColumn,
  type PickableTaskStatus,
} from "@eva/shared";
import type { Id } from "@eva/backend";
import { KanbanBoard } from "@/lib/components/kanban/KanbanBoard";
import { QuickTaskCard } from "./QuickTaskCard";
import type { SelectionToggleOptions } from "./selectionRange";
import { RunAllDialog } from "./RunAllDialog";
import { Button, Spinner, ConfirmSkipHint, skipConfirmTitle } from "@vvedantb/ui";
import { IconPlayerPlay } from "@tabler/icons-react";
import type { TaskPlacement } from "@/lib/components/quick-tasks/taskPlacement";
import {
  useQuickTaskFilters,
  useQuickTaskTodoDrafts,
  type QuickTaskColumns,
} from "./boardFilters";
import { useQuantizedNow } from "@/lib/hooks/useQuantizedNow";
import { ColumnLoadingMore } from "./ColumnLoadingMore";
import { QuickTaskDraftRow } from "./QuickTaskDraftRow";
import { useQuickTaskBoardActions } from "./useQuickTaskBoardActions";
import { useBoardTaskMenu } from "./useBoardTaskMenu";

interface QuickTasksKanbanBoardProps {
  columns: QuickTaskColumns;
  isSelecting: boolean;
  selectedIds: Set<Id<"sessions">>;
  onToggleSelect: (
    id: Id<"sessions">,
    options?: SelectionToggleOptions<Id<"sessions">>,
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
  const now = useQuantizedNow(60 * 60_000);
  const { repoIds } = placement;
  const users = useQuery(api.users.listAll);
  const [{ statuses }] = useQuickTaskFilters();
  const liveTodoDrafts = useQuickTaskTodoDrafts(repoIds);
  const todoDrafts = archived ? [] : liveTodoDrafts;
  const visibleColumns = new Set<BoardColumn>(statuses);
  const nameOf = (userId: string) => {
    const user = users?.find((u) => u._id === userId);
    return user ? (firstNameFromUser(user) ?? undefined) : undefined;
  };

  const tasks = columns.tasks ?? [];
  const taskMenu = useBoardTaskMenu({ tasks, placement, archived });
  const {
    currentUserId,
    errorTaskIdSet,
    changeStatus,
    showRunAll,
    isRunningAll,
    requestRunAll,
    runAllDialog,
  } = useQuickTaskBoardActions(tasks, archived);

  const viewerId = currentUserId ?? undefined;
  const reviewGroups = groupByReviewer(
    tasks.filter((task) => boardColumn(task) === "in_review"),
    viewerId,
  );
  const idsByColumn = new Map<BoardColumn, Id<"sessions">[]>([
    ["in_review", reviewGroups.flatMap((group) => group.rows.map((task) => task._id))],
  ]);
  for (const task of tasks) {
    const column = boardColumn(task);
    if (column === "in_review") continue;
    const ids = idsByColumn.get(column);
    if (ids) ids.push(task._id);
    else idsByColumn.set(column, [task._id]);
  }

  if (tasks.length === 0 && todoDrafts.length === 0) {
    return null;
  }

  const handleStatusChange = async (id: string, status: PickableTaskStatus) => {
    const task = tasks.find((t) => t._id === id);
    if (task) await changeStatus(task._id, status);
  };

  return (
    <>
      {taskMenu.wrap(
      <KanbanBoard
        scrollKey={placement.scrollKey}
        items={tasks}
        visibleColumns={visibleColumns}
        columnGroups={(column) =>
          column === "in_review"
            ? reviewGroups.map((group) => {
                const { title, oldest } = reviewGroupLabel(group, viewerId, nameOf, now);
                return {
                  key: `waiting-on-${group.userId}`,
                  items: group.rows,
                  header: (
                    <p className="flex items-baseline justify-between gap-2 px-1 py-1.5 text-xs font-medium text-muted-foreground">
                      <span
                        data-pii={group.userId === viewerId ? undefined : true}
                        className="min-w-0 truncate"
                      >
                        {title}
                        <span className="ml-1.5 tabular-nums text-foreground/50">
                          {group.rows.length}
                        </span>
                      </span>
                      <span className="shrink-0 text-2xs tabular-nums text-muted-foreground/70">
                        {oldest}
                      </span>
                    </p>
                  ),
                };
              })
            : undefined
        }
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
                    repoId={draft.repoId}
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
            description={task.descriptionPreview}
            status={boardColumn(task)}
            prState={task.prState}
            isAgentActive={task.isExecuting}
            hasUnread={task.hasUnread}
            isAwaitingAnswer={task.isAwaitingAnswer}
            awaitingHint={needsYouHint(task.review, viewerId, nameOf)}
            priority={task.priority}
            numId={task.numId}
            hasError={errorTaskIdSet.has(task._id)}
            sandboxStatus={task.sandboxStatus}
            scheduledAt={taskScheduledAt(task)}
            tags={task.tags}
            createdByUser={users?.find((u) => u._id === task.createdBy)}
            createdAt={workCreatedAt(task)}
            href={placement.hrefFor(task)}
            onOpenMenu={(button) => taskMenu.openKebab(task._id, button)}
            onClick={
              isSelecting
                ? (event) => {
                    event.preventDefault();
                    onToggleSelect(task._id, {
                      range: event.shiftKey,
                      orderedIds: idsByColumn.get(boardColumn(task)),
                    });
                  }
                : undefined
            }
            isSelecting={isSelecting}
            isSelected={selectedIds.has(task._id)}
            onToggleSelect={(event) =>
              onToggleSelect(task._id, {
                range: event.shiftKey,
                orderedIds: idsByColumn.get(boardColumn(task)),
              })
            }
          />
          );
          return placement.scopeCard ? placement.scopeCard(task, card) : card;
        }}
        renderOverlay={(task) => {
          const card = (
            <QuickTaskCard
              id={task._id}
              title={task.title}
              description={task.descriptionPreview}
              status={boardColumn(task)}
              prState={task.prState}
              isAgentActive={task.isExecuting}
              hasUnread={task.hasUnread}
              isAwaitingAnswer={task.isAwaitingAnswer}
              priority={task.priority}
              numId={task.numId}
              hasError={errorTaskIdSet.has(task._id)}
              sandboxStatus={task.sandboxStatus}
              scheduledAt={taskScheduledAt(task)}
              tags={task.tags}
              createdByUser={users?.find((u) => u._id === task.createdBy)}
              createdAt={workCreatedAt(task)}
              isSelecting={isSelecting}
              isSelected={selectedIds.has(task._id)}
            />
          );
          return placement.scopeCard ? placement.scopeCard(task, card) : card;
        }}
      />,
      )}
      <RunAllDialog {...runAllDialog} />
    </>
  );
}
