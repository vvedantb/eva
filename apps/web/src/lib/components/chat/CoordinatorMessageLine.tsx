import { createContext, use } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import {
  coordinatorLineShowsEva,
  coordinatorMessageSender,
  type CoordinatorLink,
} from "@eva/shared/coordinatorExchange";
import { EvaIcon } from "@/lib/components/EvaIcon";
import { SystemMessageLine } from "./SystemMessageLine";

/**
 * Opens the read-only coordinator ↔ task thread over the chat. Provided by
 * `SubagentThreadLayer`; outside it the line is plain text.
 */
export const OpenCoordinatorExchangeContext = createContext<
  ((taskId: Id<"agentTasks">) => void) | undefined
>(undefined);

/**
 * The "Message from …" line in place of a message the coordinator sent to a
 * task, or a task sent to its coordinator. "View message" opens their whole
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
  return (
    <SystemMessageLine onView={open ? () => open(link.taskId) : undefined}>
      <span>Message from</span>
      {coordinatorLineShowsEva(link.direction) ? (
        <EvaIcon size={14} label={null} />
      ) : null}
      <span className="min-w-0 truncate font-medium">{sender}</span>
    </SystemMessageLine>
  );
}
