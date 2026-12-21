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
  IconMessageReply,
} from "@tabler/icons-react";
import { messageLinkHref, previewCommentLinkHref } from "@eva/shared/messageLink";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { MentionText } from "@/lib/components/mentions";
import { withEvaMentionToken } from "@eva/shared/evaMention";
import { UserMessageAttachments } from "@/lib/components/chat/UserMessageAttachments";
import { CommentPost, commentMenuItems } from "@/lib/components/comments/CommentPost";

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
    <CommentPost
      card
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
    >
      {page}
      <MentionText
        text={withEvaMentionToken(comment.feedback)}
        className="whitespace-pre-wrap break-words text-sm"
      />
      <CommentImages comment={comment} />
      <DetachedNote detached={detached} />
      <WaitingNote comment={comment} />
      <ResolvedNote comment={comment} />
      {comment.kind === "message" ? (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => onOpenThread(comment.id)}
          >
            <IconMessageReply className="size-3.5" aria-hidden />
            {comment.replies > 0
              ? PREVIEW_COMMENTS_COPY.viewReplies(comment.replies)
              : PREVIEW_COMMENTS_COPY.reply}
            {comment.replies > 0 && comment.lastReplyAt !== undefined ? (
              <span className="font-normal text-muted-foreground tabular-nums">
                {compactRelativeTime(comment.lastReplyAt)}
              </span>
            ) : null}
          </Button>
          <ResolveButton comment={comment} />
          {onView ? <ViewButton comment={comment} onView={onView} /> : null}
        </div>
      ) : null}
    </CommentPost>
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
