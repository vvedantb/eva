import { IconArrowsDiagonal, IconGripHorizontal, IconX } from "@vvedantb/ui/icons";
import {
  cn,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@vvedantb/ui";
import type { PointerGestureHandlers } from "../usePreviewMiniPlayerFrame";

const BUTTON_CLASS =
  "motion-press flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground active:scale-[0.9] hover:bg-accent-soft hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/40";

export function PreviewMiniPlayerChrome({
  title,
  moveHandlers,
  isMoving,
  expandLabel,
  onExpand,
  onClose,
}: {
  title: string;
  moveHandlers: PointerGestureHandlers;
  isMoving: boolean;
  expandLabel: string;
  onExpand: () => void;
  onClose: () => void;
}) {
  return (
    <div
      {...moveHandlers}
      className={cn(
        "flex shrink-0 select-none items-center gap-1.5 bg-surface-secondary px-2 py-1.5 touch-none",
        isMoving ? "cursor-grabbing" : "cursor-grab",
      )}
    >
      <IconGripHorizontal
        size={14}
        className="shrink-0 text-muted-foreground/70"
      />
      <span className="min-w-0 flex-1 truncate text-xs font-medium">
        {title}
      </span>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onExpand}
            onPointerDown={(event) => event.stopPropagation()}
            aria-label={expandLabel}
            className={BUTTON_CLASS}
          >
            <IconArrowsDiagonal size={14} />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{expandLabel}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onClose}
            onPointerDown={(event) => event.stopPropagation()}
            aria-label="Close"
            className={BUTTON_CLASS}
          >
            <IconX size={14} />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">Close</TooltipContent>
      </Tooltip>
    </div>
  );
}
