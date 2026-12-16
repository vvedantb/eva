import { IconQuote } from "@tabler/icons-react";
import { cn, Surface } from "@vvedantb/ui";

const LINE_CLAMP = { 2: "line-clamp-2", 4: "line-clamp-4" } as const;

/**
 * A quote of another chat message: a muted quote mark and the quoted text in
 * a card. A click shows the quoted message in the conversation (`onShow`).
 * Used for a citation in a person's message and for the message a
 * coordinator reply part answers.
 */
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
    <Surface density="none" className="overflow-hidden">
      {/* design-check-ignore-next-line — a full-width quote row inside the Surface; Button would force control height and padding */}
      <button
        type="button"
        disabled={!onShow}
        onClick={onShow}
        title={onShow ? "Show in conversation" : undefined}
        className={cn(
          "flex w-full items-start gap-2 px-3 py-2.5 text-left text-xs leading-relaxed text-muted-foreground",
          onShow &&
            "transition-colors hover:bg-surface-secondary/40 hover:text-foreground",
        )}
      >
        <IconQuote className="mt-0.5 size-3.5 shrink-0" />
        <span className={cn("min-w-0", LINE_CLAMP[lines])}>{text}</span>
      </button>
    </Surface>
  );
}
