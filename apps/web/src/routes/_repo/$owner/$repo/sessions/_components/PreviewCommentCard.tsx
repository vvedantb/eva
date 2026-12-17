import { useState } from "react";
import type { FunctionReturnType } from "convex/server";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { compactRelativeTime } from "@eva/shared/dates";
import { useThreadReadState } from "@eva/shared/chatReadState";
import { PREVIEW_COMMENTS_COPY } from "@eva/shared/previewComments";
import { userInitials } from "@eva/shared";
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
import { ReplyComposer } from "@/lib/components/chat/replies/ReplyThreadView";
import { ThreadSummary } from "@/lib/components/chat/replies/ThreadSummary";

export type PreviewComment = FunctionReturnType<
  typeof api.previewComments.list
>[number];

/**
 * One preview comment: who said what, where, Eva's answer to an @Eva comment,
 * and its thread, which opens inline for the team to discuss and @Eva.
 */
export function PreviewCommentCard({
  comment,
  detached,
  onView,
}: {
  comment: PreviewComment;
  detached: boolean;
  onView: (comment: PreviewComment) => void;
}) {
  const setResolved = useMutation(api.previewComments.setResolved);
  const [threadOpen, setThreadOpen] = useState(false);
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
        <InitialsAvatar initials={userInitials({ fullName: comment.author })} />
        <span className="shrink-0 font-medium text-foreground">
          {comment.author}
        </span>
        <span className="min-w-0 truncate rounded-control border border-border bg-background px-1.5 py-0.5 font-mono text-foreground">
          {comment.element}
        </span>
        <span className="ml-auto shrink-0 tabular-nums">
          {compactRelativeTime(comment.timestamp)}
        </span>
      </div>
      <p className="whitespace-pre-wrap break-words text-sm">
        {comment.feedback}
      </p>
      {detached ? (
        <>
          <p className="mt-2 text-2xs text-warning">
            {PREVIEW_COMMENTS_COPY.detached}
          </p>
          {comment.snapshotUrl ? (
            <img
              src={comment.snapshotUrl}
              alt={PREVIEW_COMMENTS_COPY.snapshotAlt}
              loading="lazy"
              onError={(event) => {
                event.currentTarget.hidden = true;
              }}
              className="mt-1.5 max-h-40 w-full rounded-control bg-surface-secondary object-cover"
            />
          ) : null}
        </>
      ) : null}
      <CommentReply comment={comment} />
      {comment.kind === "message" && comment.replies > 0 ? (
        <div className="mt-1.5 -ml-1">
          <ThreadSummary
            rootId={comment.id}
            replyCount={comment.replies}
            replierIds={comment.replierIds}
            onOpen={() => setThreadOpen(!threadOpen)}
          />
        </div>
      ) : null}
      {comment.kind === "message" && threadOpen ? (
        <CommentThread id={comment.id} />
      ) : null}
      {resolved ? (
        <p className="mt-2 text-2xs text-muted-foreground">
          Resolved by {resolved.byName} · {compactRelativeTime(resolved.at)}
        </p>
      ) : null}
      {comment.kind === "message" ? (
        <div className="mt-2 flex items-center gap-1">
          {comment.replies === 0 && !threadOpen ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => setThreadOpen(true)}
            >
              <IconMessageReply className="size-3.5" aria-hidden />
              {PREVIEW_COMMENTS_COPY.reply}
            </Button>
          ) : null}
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

function CommentReply({ comment }: { comment: PreviewComment }) {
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

function CommentThread({ id }: { id: Id<"messages"> }) {
  const replies = useQuery(api.previewComments.thread, { id });
  const reply = useMutation(api.previewComments.reply);
  useThreadReadState({ rootId: id, active: true });
  if (replies === undefined) return null;
  return (
    <div className="mt-2 flex flex-col gap-2">
      {replies.map((post) => (
        <div key={post.id} className="text-xs">
          <p className="mb-0.5 flex items-center gap-1.5 text-2xs text-muted-foreground">
            <span className="font-medium text-foreground">{post.author}</span>
            <span className="tabular-nums">
              {compactRelativeTime(post.timestamp)}
            </span>
          </p>
          {post.working ? (
            <p className="flex items-center gap-1.5 text-muted-foreground">
              <span className="size-1.5 animate-pulse rounded-full bg-primary" />
              {PREVIEW_COMMENTS_COPY.working}
            </p>
          ) : (
            <p className="whitespace-pre-wrap break-words">{post.text}</p>
          )}
        </div>
      ))}
      <ReplyComposer
        placeholder={PREVIEW_COMMENTS_COPY.replyPlaceholder}
        onSend={(content) => reply({ id, content })}
      />
    </div>
  );
}
