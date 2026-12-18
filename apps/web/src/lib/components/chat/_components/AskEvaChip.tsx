import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import { ASK_EVA_LABEL } from "@eva/shared/replyTriage";
import { Button, toast } from "@vvedantb/ui";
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
    <Button
      size="xs"
      variant="secondary"
      className={className}
      onClick={() => {
        askEva({ messageId }).catch(() => toast.error("Couldn't ask Eva"));
      }}
    >
      <IconEva title="Eva" size={12} />
      {ASK_EVA_LABEL}
    </Button>
  );
}
