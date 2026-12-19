import { cn, Badge, KanbanBoard } from "@vvedantb/ui";
import type { ReactNode, RefCallback } from "react";

import type { IconCircle } from "@tabler/icons-react";
import { TASK_STATUSES } from "@/lib/components/tasks/TaskStatusBadge";

export { TASK_STATUSES as KANBAN_STATUSES };

export const KANBAN_COLUMN_WIDTH_CLASS =
  "min-w-[70vw] flex-1 sm:min-w-0 sm:flex-[1_0_calc((100%-0.75rem)/2)] lg:flex-[1_0_calc((100%-1.5rem)/3)] xl:flex-[1_0_calc((100%-2.25rem)/4)] 2xl:flex-[1_0_calc((100%-3rem)/5)]";

interface ColumnConfig {
  bg: string;
  cardBg?: string;
  text: string;
  label: string;
  icon: typeof IconCircle;
}

interface KanbanColumnProps {
  id: string;
  config: ColumnConfig;
  count: number;
  countLabel?: string;
  children: ReactNode;
  droppable?: boolean;
  headerExtra?: ReactNode;
  emptyLabel?: string;
  scrollRef?: RefCallback<HTMLDivElement>;
  className?: string;
}

export function KanbanColumn({
  id,
  config,
  count,
  countLabel,
  children,
  droppable = true,
  headerExtra,
  emptyLabel = "No items",
  scrollRef,
  className,
}: KanbanColumnProps) {
  const Icon = config.icon;

  return (
    <KanbanBoard
      id={id}
      disabled={!droppable}
      className={cn(
        "flex min-h-0 min-w-0 flex-1 self-stretch flex-col overflow-clip bg-surface-secondary/40",
        className,
      )}
    >
      <div className="flex shrink-0 flex-row items-center justify-between p-2">
        <Badge
          variant="outline"
          className={`${config.bg} ${config.text} gap-1.5 py-1`}
        >
          <Icon size={14} className={config.text} />
          {config.label}
          <span className="tabular-nums text-foreground/50">
            {countLabel ?? count}
          </span>
        </Badge>
        {headerExtra}
      </div>
      <div
        ref={scrollRef}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain p-1.5 pt-0 scrollbar scroll-fade-end md:p-1.5 md:pt-0"
      >
        {count === 0 ? (
          <div className="flex flex-1 items-center justify-center py-6 text-xs text-muted-foreground/50">
            {emptyLabel}
          </div>
        ) : null}
        {children}
      </div>
    </KanbanBoard>
  );
}
