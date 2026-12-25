import type { WorkRow } from "@eva/shared/workRows";
import { IconChevronDown } from "@tabler/icons-react";
import { cn } from "@vvedantb/ui";
import {
  isWorkRowOpen,
  WorkRows,
  type WorkRowActions,
} from "@/lib/components/sidebar/_components/WorkRows";
import { SESSIONS_ROW_X } from "@/lib/components/sidebar/_utils/sessionsSidebarLayout";

/**
 * One status section of the Work sidebar. Closed, its heading shows the row
 * count and only the row of the open chat stays listed.
 */
export function WorkStatusSection({
  sectionKey,
  label,
  rows,
  open,
  onToggle,
  ...actions
}: WorkRowActions & {
  sectionKey: string;
  label: string;
  rows: WorkRow[];
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <div>
      {/* design-check-ignore-next-line — a full-width section header row; Button would force control height and padding */}
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={cn(
          "motion-press flex min-h-8 w-full items-center gap-1.5 rounded-menu-item text-left text-xs font-medium text-muted-foreground hover:bg-sidebar-accent/50 active:scale-[0.99]",
          SESSIONS_ROW_X,
        )}
      >
        {label}
        {open ? null : (
          <span className="text-2xs tabular-nums">{rows.length}</span>
        )}
        <IconChevronDown
          size={14}
          className={cn(
            "shrink-0 transition-transform duration-[var(--motion-base)]",
            !open && "-rotate-90",
          )}
        />
      </button>
      <WorkRows
        {...actions}
        layoutId={`work-${sectionKey}`}
        rows={
          open
            ? rows
            : rows.filter((row) => isWorkRowOpen(row, actions.pathname))
        }
        showApp
      />
    </div>
  );
}
