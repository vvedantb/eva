import { useQuery } from "convex-helpers/react/cache/hooks";
import { IconMessages } from "@tabler/icons-react";
import { Button, ConversationEmptyState } from "@vvedantb/ui";
import type { FunctionReturnType } from "convex/server";
import { api } from "@eva/backend";
import { ThreadSummary } from "@/lib/components/chat/replies/ThreadSummary";
import type { ChatParentId } from "@/lib/components/chat/chatBodyUtils";
import { CommentPost, commentMenuItems } from "@/lib/components/comments/CommentPost";
import { messageLinkUrl } from "@/lib/components/chat/messageLink";
import { PreviewCommentPage } from "@/lib/components/chat/PreviewCommentPage";
import { PreviewCommentCard } from "@/lib/components/previewComments/PreviewCommentCard";
import { replyThreadLinkHref } from "@eva/shared/messageLink";
import {
  COMMENT_ORDER_KEYS,
  inCommentOrder,
  type CommentOrder,
} from "@eva/shared/commentOrder";
import {
  CommentOrderButton,
  useCommentOrder,
} from "@/lib/components/comments/CommentOrderButton";

/**
 * The Replies tab with no thread open: a Replies title over the chat's
 * messages that have replies, by latest reply in the chosen order. A preview
 * comment shows as its drawer card; a row opens its thread.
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
  const [order, setOrder] = useCommentOrder(COMMENT_ORDER_KEYS.replies);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-2 px-3">
        <IconMessages className="size-4 text-muted-foreground" />
        <span className="text-sm font-medium">Replies</span>
        {threads && threads.length > 1 ? (
          <div className="ml-auto">
            <CommentOrderButton order={order} onChange={setOrder} />
          </div>
        ) : null}
      </div>
      {threads ? (
        <ReplyThreadRows threads={threads} order={order} onOpen={onOpen} />
      ) : null}
    </div>
  );
}

type ThreadSummaryRow = FunctionReturnType<
  typeof api.messages.listThreadSummaries
>[number];

function ReplyThreadRows({
  threads,
  order,
  onOpen,
}: {
  threads: ThreadSummaryRow[];
  order: CommentOrder;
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
      {inCommentOrder(threads, order).map((thread) => (
        <li key={thread.rootId}>
          {thread.kind === "preview" ? (
            <PreviewCommentCard
              comment={thread.comment}
              detached={false}
              hrefs={threadHrefs(thread.rootId)}
              page={
                <PreviewCommentPage
                  messageId={thread.rootId}
                  comment={{
                    text: thread.comment.feedback,
                    pagePath: thread.comment.pagePath,
                    pageTitle: thread.comment.pageTitle,
                  }}
                />
              }
              onOpenThread={onOpen}
            />
          ) : (
            <ChatThreadCard thread={thread} onOpen={onOpen} />
          )}
        </li>
      ))}
    </ul>
  );
}

function threadHrefs(rootId: string) {
  return {
    messageHref: messageLinkUrl(rootId),
    threadHref: replyThreadLinkHref(window.location.href, rootId),
  };
}

function ChatThreadCard({
  thread,
  onOpen,
}: {
  thread: Extract<ThreadSummaryRow, { kind: "chat" }>;
  onOpen: (rootId: string) => void;
}) {
  return (
    <CommentPost
      card
      author={
        thread.authorId
          ? { kind: "person", name: thread.author }
          : { kind: "eva" }
      }
      at={thread.rootAt}
      content={thread.content}
      menuItems={commentMenuItems({
        onReply: () => onOpen(thread.rootId),
        ...threadHrefs(thread.rootId),
      })}
    >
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
          lastReplyAt={thread.lastReplyAt}
          onOpen={() => onOpen(thread.rootId)}
        />
      </div>
    </CommentPost>
  );
}
