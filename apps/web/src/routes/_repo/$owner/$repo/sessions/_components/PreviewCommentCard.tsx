import type { FunctionReturnType } from "convex/server";
import { api, type Id } from "@eva/backend";
import { compactRelativeTime } from "@eva/shared/dates";
import {
  PREVIEW_COMMENTS_COPY,
  previewAuthorInitials,
  showsPreviewElementInfo,
} from "@eva/shared/previewComments";
import { previewCommentImages } from "@eva/shared/attachmentLabels";
import { InitialsAvatar } from "@eva/shared/user-initials";
import { useMutation } from "convex/react";
import { cn, Button } from "@vvedantb/ui";
import {
  IconArrowBackUp,
  IconArrowUpRight,
  IconCheck,
  IconMessageReply,
} from "@tabler/icons-react";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { MentionText } from "@/lib/components/mentions";
import { withEvaMentionToken } from "@eva/shared/evaMention";
import { UserMessageAttachments } from "@/lib/components/chat/UserMessageAttachments";

export type PreviewComment = FunctionReturnType<
  typeof api.previewComments.list
>[number];

/**
 * One top-level preview comment in the drawer list: who said what, where,
 * Eva's answer to an @Eva comment, and the way into its thread.
 */
export function PreviewCommentCard({
  comment,
  detached,
  onView,
  onOpenThread,
}: {
  comment: PreviewComment;
  detached: boolean;
  onView: (comment: PreviewComment) => void;
  onOpenThread: (id: Id<"messages">) => void;
}) {
  const resolved = comment.kind === "message" ? comment.resolved : undefined;
  return (
    <div
      data-comment-id={comment.id}
      className={cn(
        "rounded-surface bg-card p-2.5 smooth-shadow-ring",
        resolved && "opacity-70",
      )}
    >
      <div className="mb-1.5 flex items-center gap-1.5 text-2xs text-muted-foreground">
        <InitialsAvatar initials={previewAuthorInitials(comment.author)} />
        <span className="shrink-0 font-medium text-foreground">
          {comment.author}
        </span>
        <ElementChip comment={comment} />
        <span className="ml-auto shrink-0 tabular-nums">
          {compactRelativeTime(comment.timestamp)}
        </span>
      </div>
      <MentionText
        text={withEvaMentionToken(comment.feedback)}
        className="whitespace-pre-wrap break-words text-sm"
      />
      <CommentImages comment={comment} />
      <DetachedNote detached={detached} />
      <CommentReply comment={comment} />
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
          </Button>
          <ResolveButton comment={comment} />
          <Button
            size="sm"
            variant="secondary"
            className="ml-auto h-7 px-2 text-xs"
            onClick={() => onView(comment)}
          >
            {PREVIEW_COMMENTS_COPY.view}
            <IconArrowUpRight className="size-3.5" aria-hidden />
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The commented element, as the one-line mono chip the card and thread share.
 * Hidden when the comment has a screenshot (`showsPreviewElementInfo`).
 */
export function ElementChip({ comment }: { comment: PreviewComment }) {
  if (!showsPreviewElementInfo(comment.snapshotUrl)) return null;
  return (
    <span className="min-w-0 truncate rounded-control border border-border bg-background px-1.5 py-0.5 font-mono text-2xs text-foreground">
      {comment.element}
    </span>
  );
}

/** The comment's screenshot and attachments (`CommentAttachments`). */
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

/** The comment's element is not found on the current page (`resolvePreviewAnchor`). */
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

export function CommentReply({ comment }: { comment: PreviewComment }) {
  if (comment.kind === "queued") {
    return (
      <p className="mt-2 rounded-control bg-surface-secondary px-2 py-1.5 text-xs text-warning">
        {PREVIEW_COMMENTS_COPY.queued}
      </p>
    );
  }
  const reply = comment.reply;
  if (!reply || reply.status === "stopped" || reply.status === "failed") {
    return null;
  }
  return (
    <div className="mt-2 rounded-control bg-surface-secondary px-2 py-1.5 text-xs text-muted-foreground">
      <p className="mb-0.5 font-medium text-foreground">Eva</p>
      {reply.status === "working" ? (
        <p className="flex items-center gap-1.5">
          <span className="size-1.5 animate-pulse rounded-full bg-primary" />
          {PREVIEW_COMMENTS_COPY.working}
        </p>
      ) : (
        <p className="line-clamp-3 break-words">{reply.excerpt}</p>
      )}
    </div>
  );
}
