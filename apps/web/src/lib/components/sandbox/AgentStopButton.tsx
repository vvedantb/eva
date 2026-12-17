import { IconPlayerStop } from "@tabler/icons-react";
import { Button } from "@vvedantb/ui";
import type { RequestAgentStop } from "@/lib/components/chat/useStopBackgroundAgent";

/**
 * Stop for one background agent. It only asks: the confirm dialog from
 * `useStopBackgroundAgent` runs the stop and shows its progress.
 */
export function AgentStopButton({
  toolUseId,
  title,
  onRequestStop,
}: {
  toolUseId: string;
  title?: string;
  onRequestStop: RequestAgentStop;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="shrink-0"
      onClick={(event) => {
        event.stopPropagation();
        onRequestStop(toolUseId, title);
      }}
    >
      <IconPlayerStop className="size-3.5" />
      Stop
    </Button>
  );
}
