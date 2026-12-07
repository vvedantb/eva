import { api } from "@eva/backend";
import {
  coordinatorLineShowsEva,
  coordinatorMessageSender,
  type CoordinatorLink,
} from "@eva/shared/coordinatorExchange";
import { useQuery } from "convex/react";
import { EvaMark } from "@/ui/EvaMark";
import { SystemMessageLabel, SystemMessageLine } from "@/chat/SystemMessageLine";

/**
 * The "Message from …" line in place of a message between a project's
 * coordinator and one task, as the web `CoordinatorMessageLine`. A tap opens
 * their whole exchange, read-only.
 */
export function CoordinatorMessageLine({ link, onPress }: { link: CoordinatorLink; onPress: () => void }) {
  const task = useQuery(
    api.projects.coordinatorExchangeTask,
    link.direction === "to_coordinator" ? { taskId: link.taskId } : "skip",
  );
  const sender = coordinatorMessageSender(link.direction, task);
  if (sender === undefined) return null;
  return (
    <SystemMessageLine onView={onPress}>
      <SystemMessageLabel>Message from</SystemMessageLabel>
      {coordinatorLineShowsEva(link.direction) ? <EvaMark size={14} /> : null}
      <SystemMessageLabel strong>{sender}</SystemMessageLabel>
    </SystemMessageLine>
  );
}
