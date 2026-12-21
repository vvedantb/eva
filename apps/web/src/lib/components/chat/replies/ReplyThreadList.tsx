import { useQuery } from "convex-helpers/react/cache/hooks";
import { IconMessages } from "@tabler/icons-react";
import { Button, ConversationEmptyState } from "@vvedantb/ui";
import type { FunctionReturnType } from "convex/server";
import { api } from "@eva/backend";
import { compactRelativeTime } from "@eva/shared/dates";
import { IconEva } from "@vvedantb/ui/brand";
import { InitialsAvatar } from "@eva/shared/user-initials";
import { previewAuthorInitials } from "@eva/shared/previewComments";
import { ThreadSummary } from "@/lib/components/chat/replies/ThreadSummary";
import type { ChatParentId } from "@/lib/components/chat/chatBodyUtils";

/**
 * The Replies tab with no thread open: a Replies title over the chat's
 * messages that have replies, latest first. A row opens its thread.
 */
export function ReplyThreadList({
  chatParentId,
  onOpen,
}: {
  chatParentId: ChatParentId;
  onOpen: (rootId: string) => void;
}) {
  const threads = useQuery(api.messages.listThreadSummaries, {
    parentId: chatParentId,
  });
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-2 px-3">
        <IconMessages className="size-4 text-muted-foreground" />
        <span className="text-sm font-medium">Replies</span>
      </div>
      {threads ? <ReplyThreadRows threads={threads} onOpen={onOpen} /> : null}
    </div>
  );
}

export function ReplyThreadRows({
  threads,
  onOpen,
}: {
  threads: FunctionReturnType<typeof api.messages.listThreadSummaries>;
  onOpen: (rootId: string) => void;
}) {
  if (threads.length === 0) {
    return (
      <ConversationEmptyState
        icon={<IconMessages className="size-10 text-muted-foreground/60" />}
        title="No replies yet."
        description=""
      />
    );
  }
  return (
    <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
      {threads.map((thread) => (
        <li
          key={thread.rootId}
          className="rounded-surface bg-card p-2.5 smooth-shadow-ring"
        >
          <div className="mb-1.5 flex items-center gap-1.5 text-2xs text-muted-foreground">
            {thread.authorId ? (
              <InitialsAvatar initials={previewAuthorInitials(thread.author)} />
            ) : (
              <IconEva title="Eva" size={16} />
            )}
            <span className="truncate font-medium text-foreground">
              {thread.author}
            </span>
            <span className="ml-auto shrink-0 tabular-nums">
              {compactRelativeTime(thread.rootAt)}
            </span>
          </div>
          <Button
            variant="ghost"
            className="h-auto w-full justify-start whitespace-normal p-0 text-left text-sm font-normal text-foreground hover:bg-transparent hover:text-foreground"
            onClick={() => onOpen(thread.rootId)}
          >
            <span className="line-clamp-4 break-words">{thread.preview}</span>
          </Button>
          <div className="mt-2">
            <ThreadSummary
              rootId={thread.rootId}
              replyCount={thread.replyCount}
              replierIds={thread.replierIds}
              onOpen={() => onOpen(thread.rootId)}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
