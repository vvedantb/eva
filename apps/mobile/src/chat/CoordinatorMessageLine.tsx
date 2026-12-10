import { api } from "@eva/backend";
import {
  coordinatorLineShowsEva,
  coordinatorMessageSender,
  type CoordinatorLink,
} from "@eva/shared/coordinatorExchange";
import { useQuery } from "convex/react";
import { IconEva } from "@vvedantb/native-ui/brand";
import { CoordinatorExchangeMessages } from "@/chat/CoordinatorExchangeMessages";
import { SystemMessageLabel, SystemMessageLine } from "@/chat/SystemMessageLine";

/**
 * The "Message from …" line in place of a message between a project's
 * coordinator and one task, as the web `CoordinatorMessageLine`. "View
 * message" opens their whole exchange, read-only, in a sheet.
 */
export function CoordinatorMessageLine({ link }: { link: CoordinatorLink }) {
  const task = useQuery(
    api.projects.coordinatorExchangeTask,
    link.direction === "to_coordinator" ? { taskId: link.taskId } : "skip",
  );
  const sender = coordinatorMessageSender(link.direction, task);
  if (sender === undefined) return null;
  return (
    <SystemMessageLine title={`Message from ${sender}`} body={<CoordinatorExchangeMessages taskId={link.taskId} />}>
      <SystemMessageLabel>Message from</SystemMessageLabel>
      {coordinatorLineShowsEva(link.direction) ? <IconEva title="Eva" size={14} /> : null}
      <SystemMessageLabel strong>{sender}</SystemMessageLabel>
    </SystemMessageLine>
  );
}
