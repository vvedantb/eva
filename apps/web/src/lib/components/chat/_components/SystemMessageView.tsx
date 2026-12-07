import { useQuery } from "convex-helpers/react/cache/hooks";
import { IconMessages } from "@tabler/icons-react";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  Markdown,
} from "@vvedantb/ui";
import { api } from "@eva/backend";
import { systemMessageLabel } from "@eva/shared";
import { compactRelativeTime } from "@eva/shared/dates";
import { RepoSectionBreadcrumb } from "@/lib/components/RepoSectionBreadcrumb";
import { shortThreadParentTitle } from "./SubagentThreadView";

/**
 * One message no person typed (an MCP send, an automation, a PR-watch
 * wake-up), opened read-only over the chat (`?viewMessage=<messageId>`). No
 * composer.
 */
export function SystemMessageView({
  messageId,
  parentTitle,
  onClose,
}: {
  messageId: string;
  parentTitle: string;
  onClose: () => void;
}) {
  const message = useQuery(api.messages.systemMessageById, { messageId });
  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-background">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border px-3">
        <div className="min-w-0 flex-1">
          <RepoSectionBreadcrumb
            sectionLabel={shortThreadParentTitle(parentTitle)}
            onSectionClick={onClose}
            entityLabel={message ? systemMessageLabel(message) : ""}
          />
        </div>
      </div>
      {message === undefined ? null : message === null ? (
        <ConversationEmptyState
          icon={<IconMessages className="size-10 text-muted-foreground/60" />}
          title="This message is gone."
          description=""
        />
      ) : (
        <Conversation className="min-h-0 flex-1">
          <ConversationContent className="mx-auto w-full max-w-3xl gap-2 p-3">
            <span className="text-xs text-muted-foreground">
              {compactRelativeTime(message.timestamp)}
            </span>
            <Markdown>{message.content}</Markdown>
          </ConversationContent>
        </Conversation>
      )}
    </div>
  );
}
