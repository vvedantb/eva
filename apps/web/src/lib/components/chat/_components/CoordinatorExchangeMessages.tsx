import { useQuery } from "convex-helpers/react/cache/hooks";
import { IconMessages } from "@tabler/icons-react";
import {
  ConversationEmptyState,
  Markdown,
  Message as AIMessage,
  MessageContent,
} from "@vvedantb/ui";
import { api } from "@eva/backend";
import {
  coordinatorLineShowsEva,
  coordinatorMessageSender,
} from "@eva/shared/coordinatorExchange";
import { compactRelativeTime } from "@eva/shared/dates";
import { EvaIcon } from "@/lib/components/EvaIcon";

/**
 * Every message between a project's coordinator and one task, read-only. The
 * coordinator's messages sit on Eva's side, the task's on the other. Shown in
 * the "View message" dialog of a "Message from" line.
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
      {exchange.messages.map((message) => {
        const fromCoordinator = coordinatorLineShowsEva(message.direction);
        return (
          <AIMessage
            key={message._id}
            from={fromCoordinator ? "assistant" : "user"}
          >
            <div
              className={
                fromCoordinator
                  ? "flex min-w-0 flex-col items-start gap-1"
                  : "flex min-w-0 flex-col items-end gap-1"
              }
            >
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {fromCoordinator ? <EvaIcon size={14} label={null} /> : null}
                <span className="font-medium text-foreground">
                  {coordinatorMessageSender(message.direction, exchange.task)}
                </span>
                <span>{compactRelativeTime(message.timestamp)}</span>
              </span>
              <MessageContent
                className={
                  fromCoordinator
                    ? "px-1 py-1"
                    : "rounded-surface bg-surface-secondary px-3 py-2 text-foreground group-[.is-user]:bg-surface-secondary group-[.is-user]:text-foreground"
                }
              >
                <Markdown>{message.content}</Markdown>
              </MessageContent>
            </div>
          </AIMessage>
        );
      })}
    </div>
  );
}
