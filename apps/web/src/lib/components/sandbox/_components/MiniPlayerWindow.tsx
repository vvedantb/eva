import type { ReactNode } from "react";
import { m } from "motion/react";
import { cn, springTransition } from "@vvedantb/ui";
import {
  usePreviewMiniPlayerFrame,
  type MiniPlayerSlot,
} from "../usePreviewMiniPlayerFrame";
import { PreviewMiniPlayerChrome } from "./PreviewMiniPlayerChrome";

export function MiniPlayerWindow({
  entryKey,
  slot,
  label,
  title,
  expandLabel,
  onExpand,
  onClose,
  children,
}: {
  entryKey: string;
  slot: MiniPlayerSlot;
  label: string;
  title: string;
  expandLabel: string;
  onExpand: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const { style, moveHandlers, resizeHandlers, gesture } =
    usePreviewMiniPlayerFrame(entryKey, slot);

  return (
    <m.div
      role="dialog"
      aria-label={label}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={springTransition}
      style={style}
      className={cn(
        "fixed z-40 flex flex-col overflow-hidden rounded-surface bg-background smooth-shadow-ring-xl origin-bottom-right",
        gesture !== null && "select-none",
      )}
    >
      <PreviewMiniPlayerChrome
        title={title}
        moveHandlers={moveHandlers}
        isMoving={gesture === "move"}
        expandLabel={expandLabel}
        onExpand={onExpand}
        onClose={onClose}
      />
      {children}
      <div className="relative h-2.5 shrink-0 bg-surface-secondary">
        <div
          {...resizeHandlers}
          role="separator"
          aria-label="Resize window"
          aria-orientation="horizontal"
          className="absolute right-0 bottom-0 size-5 cursor-nwse-resize touch-none"
        >
          <span className="absolute right-1 bottom-1 size-1.5 rounded-full bg-muted-foreground/50" />
        </div>
      </div>
    </m.div>
  );
}
