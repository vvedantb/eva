import { createContext, use } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { cn } from "@vvedantb/ui";
import { api, type Id } from "@eva/backend";
import {
  coordinatorLineShowsEva,
  coordinatorMessageSender,
  type CoordinatorLink,
} from "@eva/shared/coordinatorExchange";
import { EvaIcon } from "@/lib/components/EvaIcon";

/**
 * Opens the read-only coordinator ↔ task thread over the chat. Provided by
 * `SubagentThreadLayer`; outside it the line is plain text.
 */
export const OpenCoordinatorExchangeContext = createContext<
  ((taskId: Id<"agentTasks">) => void) | undefined
>(undefined);

/**
 * The centered "Message from …" line under a message the coordinator sent to
 * a task, or a task sent to its coordinator. A click opens their whole
 * exchange.
 */
export function CoordinatorMessageLine({ link }: { link: CoordinatorLink }) {
  const open = use(OpenCoordinatorExchangeContext);
  const task = useQuery(
    api.projects.coordinatorExchangeTask,
    link.direction === "to_coordinator" ? { taskId: link.taskId } : "skip",
  );
  const sender = coordinatorMessageSender(link.direction, task);
  if (sender === undefined) return null;
  const body = (
    <>
      <span>Message from</span>
      {coordinatorLineShowsEva(link.direction) ? (
        <EvaIcon size={14} label={null} />
      ) : null}
      <span className="min-w-0 truncate font-medium">{sender}</span>
    </>
  );
  const className =
    "flex min-w-0 max-w-full items-center gap-1.5 rounded-control px-1.5 py-0.5 text-xs text-muted-foreground";
  return (
    <div className="mt-1 flex w-full justify-center">
      {open ? (
        // design-check-ignore-next-line — a muted inline line, not a control; Button would force control height
        <button
          type="button"
          onClick={() => open(link.taskId)}
          className={cn(
            className,
            "transition-colors hover:bg-accent-soft hover:text-foreground",
          )}
        >
          {body}
        </button>
      ) : (
        <span className={className}>{body}</span>
      )}
    </div>
  );
}
