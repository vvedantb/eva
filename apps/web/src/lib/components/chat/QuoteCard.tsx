import { cn } from "@vvedantb/ui";

const LINE_CLAMP = {
  1: "line-clamp-1",
  2: "line-clamp-2",
  4: "line-clamp-4",
} as const;

export function QuoteCard({
  text,
  onShow,
  lines = 4,
}: {
  text: string;
  onShow: (() => void) | undefined;
  lines?: keyof typeof LINE_CLAMP;
}) {
  return (
    // design-check-ignore-next-line — a full-width quote row; Button would force control height and padding
    <button
      type="button"
      disabled={!onShow}
      onClick={onShow}
      title={onShow ? "Show in conversation" : undefined}
      className={cn(
        "group flex w-full gap-2 text-left text-xs leading-relaxed text-muted-foreground",
        onShow && "transition-colors hover:text-foreground",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "w-0.5 shrink-0 rounded-full bg-foreground/22",
          onShow && "transition-colors group-hover:bg-foreground/45",
        )}
      />
      <span className={cn("min-w-0", LINE_CLAMP[lines])}>{text}</span>
    </button>
  );
}
