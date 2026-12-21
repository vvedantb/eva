import type { ReactNode } from "react";
import type { FunctionReturnType } from "convex/server";
import { api, type Id } from "@eva/backend";
import { compactRelativeTime } from "@eva/shared/dates";
import {
  PREVIEW_COMMENTS_COPY,
  previewCommentWaitingText,
} from "@eva/shared/previewComments";
import { previewCommentImages } from "@eva/shared/attachmentLabels";
import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { Button } from "@vvedantb/ui";
import {
  IconArrowBackUp,
  IconArrowUpRight,
  IconCheck,
  IconLink,
} from "@tabler/icons-react";
import { messageMenuLabel } from "@eva/shared/messageMenu";
import { copyLink } from "@/lib/utils/copyLink";
import { messageLinkHref, previewCommentLinkHref } from "@eva/shared/messageLink";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { MentionText } from "@/lib/components/mentions";
import { withEvaMentionToken } from "@eva/shared/evaMention";
import { UserMessageAttachments } from "@/lib/components/chat/UserMessageAttachments";
import { commentMenuItems } from "@/lib/components/comments/CommentPost";
import { ThreadCard } from "@/lib/components/comments/ThreadCard";
import { PreviewCommentContent } from "./PreviewCommentContent";

export type PreviewComment = FunctionReturnType<
  typeof api.previewComments.list
>[number];

export type PreviewCommentLinks = FunctionReturnType<
  typeof api.previewComments.links
>;

export function usePreviewCommentLinks(
  chatId: Id<"sessionChats"> | undefined,
): PreviewCommentLinks | undefined {
  return (
    useQuery(api.previewComments.links, chatId ? { chatId } : "skip") ?? undefined
  );
}

/** A preview comment's absolute links; the copy actions need both. */
export function previewCommentHrefs(
  links: PreviewCommentLinks | undefined,
  commentId: string,
): { messageHref?: string; threadHref?: string } {
  if (!links) return {};
  return {
    messageHref: messageLinkHref(links.chatUrl, commentId),
    threadHref: previewCommentLinkHref(links.previewUrl, commentId),
  };
}

/**
 * A preview comment's card, in the drawer and in the Replies list. `page`
 * shows the comment's page where the list does not group by page.
 */
export function PreviewCommentCard({
  comment,
  detached,
  hrefs,
  page,
  onView,
  onOpenThread,
}: {
  comment: PreviewComment;
  detached: boolean;
  hrefs: { messageHref?: string; threadHref?: string };
  page?: ReactNode;
  onView?: (comment: PreviewComment) => void;
  onOpenThread: (id: Id<"messages">) => void;
}) {
  const resolved = comment.kind === "message" ? comment.resolved : undefined;
  return (
    <ThreadCard
      commentId={comment.id}
      author={{ kind: "person", name: comment.author }}
      at={comment.timestamp}
      content={comment.feedback}
      menuItems={
        comment.kind === "message"
          ? commentMenuItems({
              onReply: () => onOpenThread(comment.id),
              ...hrefs,
            })
          : []
      }
      className={resolved ? "opacity-70" : undefined}
      thread={
        comment.kind === "message"
          ? {
              rootId: comment.id,
              replyCount: comment.replies,
              replierIds: comment.replierIds,
              lastReplyAt: comment.lastReplyAt,
            }
          : null
      }
      onOpenThread={() => {
        if (comment.kind === "message") onOpenThread(comment.id);
      }}
      actions={
        comment.kind === "message" ? (
          <>
            <ResolveButton comment={comment} />
            {onView ? <ViewButton comment={comment} onView={onView} /> : null}
          </>
        ) : null
      }
    >
      <PreviewCommentContent
        page={page}
        text={
          <MentionText
            text={withEvaMentionToken(comment.feedback)}
            className="whitespace-pre-wrap break-words text-sm"
          />
        }
        attachments={<CommentImages comment={comment} />}
      />
      <DetachedNote detached={detached} />
      <WaitingNote comment={comment} />
      <ResolvedNote comment={comment} />
    </ThreadCard>
  );
}

/** Copies the comment's preview link, in a thread's header. */
export function CopyThreadLinkButton({
  links,
  commentId,
}: {
  links: PreviewCommentLinks | undefined;
  commentId: string;
}) {
  if (!links) return null;
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      className="sm:size-6"
      aria-label={messageMenuLabel("copy-thread-link")}
      onClick={() => copyLink(previewCommentLinkHref(links.previewUrl, commentId))}
    >
      <IconLink size={14} aria-hidden />
    </Button>
  );
}

/** Reveals the comment's element in the preview; in the list and the thread. */
export function ViewButton({
  comment,
  onView,
}: {
  comment: PreviewComment;
  onView: (comment: PreviewComment) => void;
}) {
  return (
    <Button
      size="sm"
      variant="secondary"
      className="ml-auto h-7 px-2 text-xs"
      onClick={() => onView(comment)}
    >
      {PREVIEW_COMMENTS_COPY.view}
      <IconArrowUpRight className="size-3.5" aria-hidden />
    </Button>
  );
}

export function CommentImages({ comment }: { comment: PreviewComment }) {
  return (
    <CommentAttachments
      attachments={previewCommentImages(comment.snapshotUrl, comment.attachments)}
      className="mt-2 mb-0"
    />
  );
}

/**
 * Files as the chat's thumbs; an image opens the chat's image viewer. The
 * viewer is portalled, but React still bubbles its keys here: its Esc stops
 * here so it closes only the viewer, not the drawer's thread or the drawer.
 */
export function CommentAttachments({
  attachments,
  className,
}: {
  attachments: Array<{ url: string; contentType: string | null }>;
  className?: string;
}) {
  return (
    <div
      role="presentation"
      className="contents"
      onKeyDown={(event) => {
        if (event.target instanceof Node && event.currentTarget.contains(event.target)) return;
        event.stopPropagation();
      }}
    >
      <UserMessageAttachments attachments={attachments} className={className} />
    </div>
  );
}

export function DetachedNote({ detached }: { detached: boolean }) {
  if (!detached) return null;
  return (
    <p className="mt-2 text-2xs text-warning">
      {PREVIEW_COMMENTS_COPY.detached}
    </p>
  );
}

export function ResolvedNote({ comment }: { comment: PreviewComment }) {
  if (comment.kind !== "message" || !comment.resolved) return null;
  return (
    <p className="mt-2 text-2xs text-muted-foreground">
      Resolved by {comment.resolved.byName} ·{" "}
      {compactRelativeTime(comment.resolved.at)}
    </p>
  );
}

export function ResolveButton({
  comment,
}: {
  comment: Extract<PreviewComment, { kind: "message" }>;
}) {
  const setResolved = useMutation(api.previewComments.setResolved);
  const resolved = comment.resolved !== undefined;
  return (
    <Button
      size="sm"
      variant="ghost"
      className="h-7 px-2 text-xs"
      onClick={() => {
        void catchMutationError(
          setResolved({ id: comment.id, resolved: !resolved }),
          resolved
            ? PREVIEW_COMMENTS_COPY.reopenFailed
            : PREVIEW_COMMENTS_COPY.resolveFailed,
          "preview-comment-resolve",
        ).catch(() => {});
      }}
    >
      {resolved ? (
        <IconArrowBackUp className="size-3.5" aria-hidden />
      ) : (
        <IconCheck className="size-3.5" aria-hidden />
      )}
      {resolved ? PREVIEW_COMMENTS_COPY.reopen : PREVIEW_COMMENTS_COPY.resolve}
    </Button>
  );
}

function WaitingNote({ comment }: { comment: PreviewComment }) {
  const text = previewCommentWaitingText(comment);
  if (text === null) return null;
  return (
    <p className="mt-2 rounded-control bg-surface-secondary px-2 py-1.5 text-xs text-warning">
      {text}
    </p>
  );
}
