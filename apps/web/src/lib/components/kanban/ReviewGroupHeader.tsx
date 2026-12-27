import { reviewGroupLabel, type ReviewGroup } from "@eva/shared";
import { IconChevronRight } from "@tabler/icons-react";
import { cn } from "@vvedantb/ui";
import { useQuantizedNow } from "@/lib/hooks/useQuantizedNow";

/** The foldable heading over the In Review cards that wait on one person. */
export function ReviewGroupHeader({
  group,
  viewerId,
  nameOf,
  open,
  onToggle,
}: {
  group: ReviewGroup<unknown>;
  viewerId: string | undefined;
  nameOf: (userId: string) => string | undefined;
  open: boolean;
  onToggle: () => void;
}) {
  const now = useQuantizedNow(60 * 60_000);
  const { title, oldest } = reviewGroupLabel(group, viewerId, nameOf, now);
  return (
    // design-check-ignore-next-line — full-width fold heading, as the Projects and Sessions headings
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="flex w-full items-center justify-between gap-2 rounded-control px-1 py-1.5 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <span
          data-pii={group.userId === viewerId ? undefined : true}
          className="min-w-0 truncate"
        >
          {title}
        </span>
        <span className="tabular-nums text-foreground/50">
          {group.rows.length}
        </span>
        <IconChevronRight
          size={12}
          aria-hidden
          className={cn(
            "shrink-0 transition-transform duration-150",
            open && "rotate-90",
          )}
        />
      </span>
      <span className="shrink-0 text-2xs tabular-nums text-muted-foreground/70">
        {oldest}
      </span>
    </button>
  );
}
