import type { ReactNode } from "react";
import { useState } from "react";
import {
  type DragEndEvent,
  type DragStartEvent,
  type DragCancelEvent,
  pointerWithin,
} from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import { quickTaskCountLabel } from "@eva/shared/quickTaskColumns";
import { m, AnimatePresence } from "motion/react";
import { Virtuoso } from "react-virtuoso";
import { firstPaintItemCount } from "@/lib/components/virtualFirstPaint";
import {
  cn,
  KanbanCard,
  KanbanProvider,
  tokenTransition,
  toast,
} from "@vvedantb/ui";
import type { KanbanColumnDef, KanbanItem } from "@vvedantb/ui";
import { KanbanColumn, KANBAN_COLUMN_WIDTH_CLASS } from "./KanbanColumn";
import { BOARD_COLUMNS, type BoardColumn } from "@eva/shared";
import { statusConfig } from "@/lib/components/tasks/TaskStatusBadge";
import { kanbanCardGlide } from "./kanbanCardGlide";
import { columnRows, type KanbanGroup } from "./columnRows";
import { usePageEntrance } from "@/lib/firstLoad";
import { usePersistedScrollParent } from "@/lib/hooks/usePersistedScrollParent";

interface BoardItem {
  _id: string;
  title: string;
  column: BoardColumn;
}

interface KanbanBoardProps<T extends BoardItem> {
  scrollKey: string;
  items: T[];
  visibleColumns: Set<BoardColumn>;
  onMove: (item: T, target: BoardColumn) => Promise<void>;
  columnGroups: (column: BoardColumn) => KanbanGroup<T>[];
  renderCard: (item: T) => ReactNode;
  renderOverlay: (item: T) => ReactNode;
  fillHeight?: boolean;
  columnExtra?: (status: BoardColumn) => ReactNode;
  columnCount: (status: BoardColumn) => ColumnCount;
  onColumnEndReached?: (status: BoardColumn) => void;
  columnFooter?: (status: BoardColumn) => ReactNode;
}

type ColumnCount = { count: number; capped: boolean };

const COLUMNS: KanbanColumnDef[] = BOARD_COLUMNS.map((status) => ({
  id: status,
  name: statusConfig[status].label,
}));

export function KanbanBoard<T extends BoardItem>({
  scrollKey,
  items,
  visibleColumns,
  onMove,
  renderCard,
  renderOverlay,
  fillHeight = false,
  columnGroups,
  columnExtra,
  columnCount,
  onColumnEndReached,
  columnFooter,
}: KanbanBoardProps<T>) {
  const animated = usePageEntrance();
  const [activeItem, setActiveItem] = useState<T | null>(null);
  const [activeOverlayWidth, setActiveOverlayWidth] = useState<number | null>(
    null,
  );
  const [droppedId, setDroppedId] = useState<string | null>(null);

  const itemsById = new Map(items.map((item) => [item._id, item]));

  const kanbanData: KanbanItem[] = items.map((item) => ({
    id: item._id,
    name: item.title,
    column: item.column,
  }));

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

    const target =
      BOARD_COLUMNS.find((column) => column === overId) ??
      itemsById.get(overId)?.column;
    if (target === undefined) return;
    setDroppedId(activeId);
    try {
      await onMove(activeItemData, target);
    } catch (err) {
      console.error("Failed to move card:", err);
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
      className={cn(
        fillHeight
          ? "flex min-w-0 flex-1 min-h-0 flex-col gap-3"
          : "space-y-3",
        animated && "animate-in fade-in duration-300",
      )}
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
            {BOARD_COLUMNS.flatMap((status) =>
              visibleColumns.has(status)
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
                        count={columnCount(status)}
                        onEndReached={
                          onColumnEndReached
                            ? () => onColumnEndReached(status)
                            : undefined
                        }
                        footer={columnFooter?.(status)}
                        groups={columnGroups(status)}
                        headerExtra={columnExtra?.(status)}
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

function VirtualKanbanColumn<T extends BoardItem>({
  scrollKey,
  status,
  groups,
  count,
  headerExtra,
  renderCard,
  droppedId,
  onEndReached,
  footer,
}: {
  scrollKey: string;
  status: BoardColumn;
  groups: KanbanGroup<T>[];
  count: ColumnCount;
  onEndReached?: () => void;
  footer?: ReactNode;
  headerExtra?: ReactNode;
  renderCard: (item: T) => ReactNode;
  droppedId: string | null;
}) {
  const { scrollParent, scrollRef } = usePersistedScrollParent(
    `${scrollKey}/kanban/${status}`,
  );

  const [seen, setSeen] = useState(false);
  const rows = columnRows(groups);
  const itemIds = rows.flatMap((row) => (row.kind === "item" ? [row.item._id] : []));

  return (
    <KanbanColumn
      id={status}
      config={statusConfig[status]}
      count={count.count}
      countLabel={quickTaskCountLabel(count)}
      headerExtra={headerExtra}
      scrollRef={(node) => {
        scrollRef(node);
        if (!node || seen) return undefined;
        if (isAlreadyNearView(node)) {
          setSeen(true);
          return undefined;
        }
        return watchUntilNearView(node, () => setSeen(true));
      }}
    >
      <SortableContext items={itemIds}>
        {scrollParent && seen && (
          <Virtuoso
            customScrollParent={scrollParent}
            totalCount={rows.length}
            initialItemCount={firstPaintItemCount(rows.length)}
            overscan={200}
            endReached={onEndReached}
            computeItemKey={(index) => rows[index]?.key ?? index}
            itemContent={(index) => {
              const row = rows[index];
              if (row.kind === "header") return row.node;
              const { item } = row;
              return (
                <m.div
                  className="pb-1.5"
                  {...kanbanCardGlide(
                    item._id === droppedId ? null : item._id,
                  )}
                >
                  <KanbanCard id={item._id}>{renderCard(item)}</KanbanCard>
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

function isAlreadyNearView(column: HTMLElement): boolean {
  const scroller = column.closest("[data-kanban-scroller]");
  if (!scroller) return true;
  const box = column.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  return (
    box.right >= view.left - NEAR_VIEW_PX && box.left <= view.right + NEAR_VIEW_PX
  );
}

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
