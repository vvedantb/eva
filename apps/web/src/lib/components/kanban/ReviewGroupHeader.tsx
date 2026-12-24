import { reviewGroupLabel, type ReviewGroup } from "@eva/shared";
import { useQuantizedNow } from "@/lib/hooks/useQuantizedNow";

/** The heading over the In Review cards that wait on one person. */
export function ReviewGroupHeader({
  group,
  viewerId,
  nameOf,
}: {
  group: ReviewGroup<unknown>;
  viewerId: string | undefined;
  nameOf: (userId: string) => string | undefined;
}) {
  const now = useQuantizedNow(60 * 60_000);
  const { title, oldest } = reviewGroupLabel(group, viewerId, nameOf, now);
  return (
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
  );
}
