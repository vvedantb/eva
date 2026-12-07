import { useQuery } from "convex-helpers/react/cache/hooks";
import { IconMessages } from "@tabler/icons-react";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  Markdown,
  Message as AIMessage,
  MessageContent,
} from "@vvedantb/ui";
import { api } from "@eva/backend";
import {
  coordinatorExchangeTaskLabel,
  coordinatorLineShowsEva,
  coordinatorMessageSender,
} from "@eva/shared/coordinatorExchange";
import { compactRelativeTime } from "@eva/shared/dates";
import { RepoSectionBreadcrumb } from "@/lib/components/RepoSectionBreadcrumb";
import { EvaIcon } from "@/lib/components/EvaIcon";
import { shortThreadParentTitle } from "./SubagentThreadView";

/**
 * Every message between a project's coordinator and one task, opened as a
 * read-only thread over the chat (`?exchange=<taskId>`). The coordinator's
 * messages sit on Eva's side, the task's on the other. No composer.
 */
export function CoordinatorExchangeView({
  taskId,
  parentTitle,
  onClose,
}: {
  taskId: string;
  parentTitle: string;
  onClose: () => void;
}) {
  const exchange = useQuery(api.projects.coordinatorExchange, { taskId });
  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-background">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border px-3">
        <div className="min-w-0 flex-1">
          <RepoSectionBreadcrumb
            sectionLabel={shortThreadParentTitle(parentTitle)}
            onSectionClick={onClose}
            entityLabel={
              exchange ? coordinatorExchangeTaskLabel(exchange.task) : ""
            }
          />
        </div>
      </div>
      {exchange === undefined ? null : exchange === null ||
        exchange.messages.length === 0 ? (
        <ConversationEmptyState
          icon={<IconMessages className="size-10 text-muted-foreground/60" />}
          title="No messages yet."
          description=""
        />
      ) : (
        <Conversation className="min-h-0 flex-1">
          <ConversationContent className="mx-auto w-full max-w-3xl gap-3 p-3">
            {exchange.messages.map((message) => {
              const fromCoordinator = coordinatorLineShowsEva(
                message.direction,
              );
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
                      {fromCoordinator ? (
                        <EvaIcon size={14} label={null} />
                      ) : null}
                      <span className="font-medium text-foreground">
                        {coordinatorMessageSender(
                          message.direction,
                          exchange.task,
                        )}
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
          </ConversationContent>
        </Conversation>
      )}
    </div>
  );
}
