import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import {
  type DragEndEvent,
  type DragStartEvent,
  type DragCancelEvent,
  pointerWithin,
} from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import {
  quickTaskColumnSize,
  quickTaskCountLabel,
} from "@eva/shared/quickTaskColumns";
import { m, AnimatePresence } from "motion/react";
import { Virtuoso } from "react-virtuoso";
import {
  cn,
  KanbanCard,
  KanbanProvider,
  tokenTransition,
  toast,
} from "@vvedantb/ui";
import type { KanbanColumnDef, KanbanItem } from "@vvedantb/ui";
import {
  KanbanColumn,
  KANBAN_STATUSES,
  KANBAN_COLUMN_WIDTH_CLASS,
} from "./KanbanColumn";
import {
  statusConfig,
  type TaskStatus,
  type DisplayTaskStatus,
} from "@/lib/components/tasks/TaskStatusBadge";
import { kanbanCardGlide } from "./kanbanCardGlide";
import { usePersistedScrollParent } from "@/lib/hooks/usePersistedScrollParent";

interface BaseTask {
  _id: string;
  title: string;
  description?: string;
  status: TaskStatus;
}

interface KanbanBoardProps<T extends BaseTask> {
  scrollKey: string;
  items: T[];
  visibleStatuses: Set<DisplayTaskStatus>;
  onStatusChange: (id: string, status: TaskStatus) => Promise<void>;
  renderCard: (item: T) => ReactNode;
  renderOverlay: (item: T) => ReactNode;
  fillHeight?: boolean;
  columnExtra?: (status: TaskStatus) => ReactNode;
  columnLead?: (status: TaskStatus) => ReactNode[];
  columnCount?: (status: TaskStatus) => ColumnCount | undefined;
  onColumnEndReached?: (status: TaskStatus) => void;
  columnFooter?: (status: TaskStatus) => ReactNode;
}

/** `capped`: the server stopped counting, so `count` is a lower bound. */
export type ColumnCount = { count: number; capped: boolean };

const COLUMNS: KanbanColumnDef[] = KANBAN_STATUSES.map((status) => ({
  id: status,
  name: statusConfig[status].label,
}));

export function KanbanBoard<T extends BaseTask>({
  scrollKey,
  items,
  visibleStatuses,
  onStatusChange,
  renderCard,
  renderOverlay,
  fillHeight = false,
  columnExtra,
  columnLead,
  columnCount,
  onColumnEndReached,
  columnFooter,
}: KanbanBoardProps<T>) {
  const [activeItem, setActiveItem] = useState<T | null>(null);
  const [activeOverlayWidth, setActiveOverlayWidth] = useState<number | null>(
    null,
  );
  const [droppedId, setDroppedId] = useState<string | null>(null);

  const itemsById = new Map(items.map((item) => [item._id, item]));

  const kanbanData: KanbanItem[] = items.map((item) => ({
    id: item._id,
    name: item.title,
    column: item.status,
  }));

  const itemsByStatus = new Map<string, T[]>();
  for (const status of KANBAN_STATUSES) {
    itemsByStatus.set(status, []);
  }
  for (const item of items) {
    itemsByStatus.get(item.status)?.push(item);
  }

  const countByStatus: Record<string, number> = {};
  for (const status of KANBAN_STATUSES) {
    countByStatus[status] = itemsByStatus.get(status)?.length ?? 0;
  }

  const handleDragStart = (event: DragStartEvent) => {
    const item = itemsById.get(String(event.active.id));
    if (item) {
      setActiveItem(item);
      const width =
        event.active.rect.current.initial?.width ??
        event.active.rect.current.translated?.width;
      setActiveOverlayWidth(width ? Math.round(width) : null);
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveItem(null);
    setActiveOverlayWidth(null);
    const { active, over } = event;
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);
    const activeItemData = itemsById.get(activeId);
    if (!activeItemData) return;

    const targetStatus = KANBAN_STATUSES.find((s) => s === overId);
    const status = targetStatus ?? itemsById.get(overId)?.status;
    if (status === undefined || status === activeItemData.status) return;
    setDroppedId(activeId);
    try {
      await onStatusChange(activeId, status);
    } catch (err) {
      console.error("Failed to update status:", err);
      toast.error("Could not move the card.");
    }
    setDroppedId(null);
  };

  const handleDragCancel = (_event: DragCancelEvent) => {
    setActiveItem(null);
    setActiveOverlayWidth(null);
  };

  return (
    <div
      className={
        fillHeight
          ? "flex min-w-0 flex-1 min-h-0 flex-col gap-3 animate-in fade-in duration-300"
          : "space-y-3 animate-in fade-in duration-300"
      }
    >
      <KanbanProvider
        columns={COLUMNS}
        data={kanbanData}
        collisionDetection={pointerWithin}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
        overlay={
          activeItem ? (
            <div
              className="pointer-events-none rotate-[1.5deg]"
              style={
                activeOverlayWidth
                  ? { width: `${activeOverlayWidth}px` }
                  : undefined
              }
            >
              {renderOverlay(activeItem)}
            </div>
          ) : null
        }
      >
        <div
          data-kanban-scroller
          className={cn(
            "flex w-full min-w-0 items-stretch gap-2 pb-1 sm:gap-3",
            fillHeight &&
              "h-full min-h-0 flex-1 overflow-x-auto overflow-y-hidden scrollbar scroll-fade-x snap-x snap-mandatory sm:snap-none",
          )}
        >
          <AnimatePresence initial={false}>
            {KANBAN_STATUSES.flatMap((status) =>
              visibleStatuses.has(status)
                ? [
                    <m.div
                      key={status}
                      layout
                      className={`flex min-h-0 self-stretch snap-center ${KANBAN_COLUMN_WIDTH_CLASS}`}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 8 }}
                      transition={tokenTransition.base}
                    >
                      <VirtualKanbanColumn
                        scrollKey={scrollKey}
                        status={status}
                        items={itemsByStatus.get(status) ?? []}
                        count={
                          columnCount?.(status) ?? {
                            count: countByStatus[status] ?? 0,
                            capped: false,
                          }
                        }
                        onEndReached={
                          onColumnEndReached
                            ? () => onColumnEndReached(status)
                            : undefined
                        }
                        footer={columnFooter?.(status)}
                        headerExtra={columnExtra?.(status)}
                        lead={columnLead?.(status) ?? []}
                        renderCard={renderCard}
                        droppedId={droppedId}
                      />
                    </m.div>,
                  ]
                : [],
            )}
          </AnimatePresence>
        </div>
      </KanbanProvider>
    </div>
  );
}

function VirtualKanbanColumn<T extends BaseTask>({
  scrollKey,
  status,
  items,
  count,
  headerExtra,
  lead,
  renderCard,
  droppedId,
  onEndReached,
  footer,
}: {
  scrollKey: string;
  status: TaskStatus;
  items: T[];
  count: ColumnCount;
  onEndReached?: () => void;
  footer?: ReactNode;
  headerExtra?: ReactNode;
  lead: ReactNode[];
  renderCard: (item: T) => ReactNode;
  droppedId: string | null;
}) {
  const { scrollParent, scrollRef } = usePersistedScrollParent(
    `${scrollKey}/quick-tasks/kanban/${status}`,
  );

  const [seen, setSeen] = useState(false);
  const itemIds = useMemo(() => items.map((item) => item._id), [items]);
  const size = quickTaskColumnSize(count, items.length, lead.length);

  return (
    <KanbanColumn
      id={status}
      config={statusConfig[status]}
      count={size.count}
      countLabel={quickTaskCountLabel(size)}
      headerExtra={headerExtra}
      scrollRef={(node) => {
        scrollRef(node);
        return node && !seen
          ? watchUntilNearView(node, () => setSeen(true))
          : undefined;
      }}
    >
      {lead}
      <SortableContext items={itemIds}>
        {scrollParent && seen && (
          <Virtuoso
            customScrollParent={scrollParent}
            totalCount={items.length}
            overscan={200}
            endReached={onEndReached}
            itemContent={(index) => {
              const task = items[index];
              return (
                <m.div
                  className="pb-1.5"
                  {...kanbanCardGlide(
                    task._id === droppedId ? null : task._id,
                  )}
                >
                  <KanbanCard id={task._id}>{renderCard(task)}</KanbanCard>
                </m.div>
              );
            }}
          />
        )}
      </SortableContext>
      {footer}
    </KanbanColumn>
  );
}

const NEAR_VIEW_PX = 64;

/**
 * Calls `onNear` once `column` comes within `NEAR_VIEW_PX` of the board's
 * visible area. A board scrolls sideways; a column off to the side renders
 * its header and count but not its cards until the user scrolls to it.
 */
function watchUntilNearView(column: HTMLElement, onNear: () => void) {
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      onNear();
    },
    {
      root: column.closest("[data-kanban-scroller]"),
      rootMargin: `0px ${NEAR_VIEW_PX}px`,
    },
  );
  observer.observe(column);
  return () => observer.disconnect();
}
