import { threadTurnStatusText } from "@eva/shared";
import { TypingDots } from "@/lib/components/chat/TypingIndicator";

export function ThreadTurnStatus({
  preview,
  hasQuestion,
  onOpen,
}: {
  preview: string;
  hasQuestion: boolean;
  onOpen: () => void;
}) {
  return (
    <div
      aria-live="polite"
      className="mx-auto flex w-[calc(100%-1.5rem)] min-w-0 items-center gap-1.5 pb-1.5 text-xs text-muted-foreground"
    >
      <span className="shrink-0">{threadTurnStatusText(hasQuestion)}</span>
      {/* design-check-ignore-next-line — an inline text link inside a status line; Button would add control padding */}
      <button
        type="button"
        onClick={onOpen}
        className="min-w-0 truncate font-medium text-foreground underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none"
      >
        {preview}
      </button>
      {hasQuestion ? null : <TypingDots />}
    </div>
  );
}
