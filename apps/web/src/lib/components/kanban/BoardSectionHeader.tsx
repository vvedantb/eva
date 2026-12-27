import { IconChevronRight } from "@tabler/icons-react";
import { cn } from "@vvedantb/ui";

/** The foldable "Projects" or "Sessions" heading in a Board column. */
export function BoardSectionHeader({
  label,
  count,
  open,
  onToggle,
}: {
  label: string;
  count: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="pb-1.5">
      {/* design-check-ignore-next-line — full-width fold heading, styled as the project task list headings */}
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center gap-1.5 rounded-control bg-surface-secondary/60 px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        <span>{label}</span>
        <span className="tabular-nums text-muted-foreground/60">{count}</span>
        <IconChevronRight
          size={12}
          aria-hidden
          className={cn(
            "shrink-0 transition-transform duration-150",
            open && "rotate-90",
          )}
        />
      </button>
    </div>
  );
}
