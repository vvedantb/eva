import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import { ASK_EVA_LABEL } from "@eva/shared/replyTriage";
import { cn, toast } from "@vvedantb/ui";
import { IconEva } from "@vvedantb/ui/brand";

/**
 * Under a message Jev thought Eva could help with but nobody asked her
 * (`offersAskEva`): a tap wakes Eva on that message, as if it had `@Eva`.
 */
export function AskEvaChip({
  messageId,
  className,
}: {
  messageId: string;
  className?: string;
}) {
  const askEva = useMutation(api.replyTriage.askEva);
  return (
    <button
      type="button"
      className={cn(
        "motion-press inline-flex items-center gap-1 rounded-md bg-surface-secondary px-1.5 py-1 text-2xs font-medium leading-none text-foreground hover:bg-surface-tertiary active:scale-[0.97]",
        className,
      )}
      onClick={() => {
        askEva({ messageId }).catch(() => toast.error("Couldn't ask Eva"));
      }}
    >
      <IconEva title="Eva" size={12} />
      {ASK_EVA_LABEL}
    </button>
  );
}
