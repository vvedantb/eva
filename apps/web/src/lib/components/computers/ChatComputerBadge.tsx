import type { Id } from "@eva/backend";
import { Link } from "@tanstack/react-router";
import { StatusDot, Tooltip, TooltipContent, TooltipTrigger } from "@vvedantb/ui";
import { useChatComputer } from "./useChatComputer";

/** The computer a chat runs on and whether it is online, for the chat's header. */
export function ChatComputerBadge({ sessionId }: { sessionId: Id<"sessions"> }) {
  const computer = useChatComputer(sessionId);
  if (!computer) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          to="/settings/computers"
          aria-label={`${computer.name}: ${computer.status}`}
          className="inline-flex min-w-0 max-w-32 shrink-0 items-center gap-1.5 rounded-full bg-surface-secondary px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:text-foreground max-sm:min-h-8"
        >
          <StatusDot tone={computer.tone} />
          <span className="truncate">{computer.name}</span>
        </Link>
      </TooltipTrigger>
      <TooltipContent>{computer.status}</TooltipContent>
    </Tooltip>
  );
}
