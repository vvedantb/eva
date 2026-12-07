import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import {
  coordinatorLineShowsEva,
  coordinatorMessageSender,
  type CoordinatorLink,
} from "@eva/shared/coordinatorExchange";
import { EvaIcon } from "@/lib/components/EvaIcon";
import { SystemMessageLine } from "./SystemMessageLine";
import { CoordinatorExchangeMessages } from "./_components/CoordinatorExchangeMessages";

/**
 * The "Message from …" line in place of a message the coordinator sent to a
 * task, or a task sent to its coordinator. "View message" opens their whole
 * exchange in a dialog.
 */
export function CoordinatorMessageLine({ link }: { link: CoordinatorLink }) {
  const task = useQuery(
    api.projects.coordinatorExchangeTask,
    link.direction === "to_coordinator" ? { taskId: link.taskId } : "skip",
  );
  const sender = coordinatorMessageSender(link.direction, task);
  if (sender === undefined) return null;
  return (
    <SystemMessageLine
      title={`Message from ${sender}`}
      body={<CoordinatorExchangeMessages taskId={link.taskId} />}
    >
      <span>Message from</span>
      {coordinatorLineShowsEva(link.direction) ? (
        <EvaIcon size={14} label={null} />
      ) : null}
      <span className="min-w-0 truncate font-medium">{sender}</span>
    </SystemMessageLine>
  );
}
