import { useQuery } from "convex-helpers/react/cache/hooks";
import { IconMessages } from "@tabler/icons-react";
import { ConversationEmptyState, Markdown } from "@vvedantb/ui";
import { api } from "@eva/backend";
import { coordinatorExchangeSender } from "@eva/shared/coordinatorExchange";
import { ViewedMessage } from "../MessageBubble";

/**
 * Every message between a project's coordinator and one task, read-only, each
 * on the left under its sender (Eva or the task). Shown in the "View
 * conversation" dialog of a conversation line (`ConversationLine`).
 */
export function CoordinatorExchangeMessages({ taskId }: { taskId: string }) {
  const exchange = useQuery(api.projects.coordinatorExchange, { taskId });
  if (exchange === undefined) return null;
  if (exchange === null || exchange.messages.length === 0) {
    return (
      <ConversationEmptyState
        icon={<IconMessages className="size-10 text-muted-foreground/60" />}
        title="No messages yet."
        description=""
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {exchange.messages.map((message) => (
        <ViewedMessage
          key={message._id}
          sender={coordinatorExchangeSender(message.direction, exchange.task)}
          at={message.timestamp}
        >
          <Markdown>{message.content}</Markdown>
        </ViewedMessage>
      ))}
    </div>
  );
}
