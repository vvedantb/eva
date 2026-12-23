import type { ReactNode } from "react";
import { IconMessageReply } from "@tabler/icons-react";
import { Button } from "@vvedantb/ui";
import type { Id } from "@eva/backend";
import { PREVIEW_COMMENTS_COPY, type PreviewCommentStatus } from "@eva/shared/previewComments";
import type { ChatMessageActionItem } from "@/lib/components/chat/ChatMessageContextMenu";
import { ThreadSummary } from "@/lib/components/chat/replies/ThreadSummary";
import { CommentPost, type CommentAuthor } from "./CommentPost";

export interface ThreadCardThread {
  rootId: string;
  replyCount: number;
  replierIds: readonly Id<"users">[];
  lastReplyAt?: number;
}

/**
 * One thread's card: the post, then a footer with its replies (or Reply when
 * it has none) and any `actions`. Chat threads and preview comments, in the
 * Replies list and the comments drawer, all render through this. A post that
 * cannot have replies yet (a queued comment) passes no `thread`.
 */
export function ThreadCard({
  commentId,
  author,
  at,
  status,
  content,
  menuItems,
  className,
  thread,
  onOpenThread,
  actions,
  children,
}: {
  commentId?: string;
  author: CommentAuthor;
  at: number;
  status?: PreviewCommentStatus;
  content: string;
  menuItems: ChatMessageActionItem[];
  className?: string;
  thread: ThreadCardThread | null;
  onOpenThread: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <CommentPost
      card
      commentId={commentId}
      author={author}
      at={at}
      status={status}
      content={content}
      menuItems={menuItems}
      className={className}
    >
      {children}
      {thread ? (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {thread.replyCount > 0 ? (
            <ThreadSummary
              rootId={thread.rootId}
              replyCount={thread.replyCount}
              replierIds={thread.replierIds}
              lastReplyAt={thread.lastReplyAt}
              onOpen={onOpenThread}
            />
          ) : (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={onOpenThread}
            >
              <IconMessageReply className="size-3.5" aria-hidden />
              {PREVIEW_COMMENTS_COPY.reply}
            </Button>
          )}
          {actions}
        </div>
      ) : null}
    </CommentPost>
  );
}
