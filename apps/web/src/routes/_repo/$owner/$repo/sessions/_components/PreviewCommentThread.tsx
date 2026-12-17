import type { ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import { compactRelativeTime } from "@eva/shared/dates";
import { useThreadReadState } from "@eva/shared/chatReadState";
import { withEvaMentionToken } from "@eva/shared/evaMention";
import { InitialsAvatar } from "@eva/shared/user-initials";
import {
  PREVIEW_COMMENTS_COPY,
  previewAuthorInitials,
} from "@eva/shared/previewComments";
import { Button } from "@vvedantb/ui";
import { IconEva } from "@vvedantb/ui/brand";
import {
  IconArrowLeft,
  IconChevronDown,
  IconChevronUp,
  IconWorld,
  IconX,
} from "@tabler/icons-react";
import { MentionText } from "@/lib/components/mentions";
import { ReplyComposer } from "@/lib/components/chat/replies/ReplyThreadView";
import {
  CommentAttachments,
  CommentImages,
  CommentReply,
  DetachedNote,
  ResolveButton,
  ResolvedNote,
  type PreviewComment,
} from "./PreviewCommentCard";

type MessageComment = Extract<PreviewComment, { kind: "message" }>;

/** Back to the list and previous / next thread: only the drawer has a list to step through. */
export interface ThreadSteps {
  previous: string | null;
  next: string | null;
  onBack: () => void;
  onStep: (id: string) => void;
}

/**
 * One comment's thread, inside the comments drawer or a pin's popover: the
 * root comment, its chat thread replies, and a reply box pinned at the bottom.
 * The replies are the chat's own thread (`previewComments.thread` / `.reply`),
 * so a reply here shows in the chat and the other way round.
 */
export function PreviewCommentThread({
  comment,
  detached,
  steps,
  onOpenPage,
  onClose,
}: {
  comment: MessageComment;
  detached: boolean;
  steps: ThreadSteps | undefined;
  onOpenPage: ((comment: MessageComment) => void) | undefined;
  onClose: () => void;
}) {
  const replies = useQuery(api.previewComments.thread, { id: comment.id });
  const reply = useMutation(api.previewComments.reply);
  useThreadReadState({ rootId: comment.id, active: true });
  return (
    <>
      <div className="flex items-center gap-1 px-3 pt-2 pb-1">
        {steps ? (
          <Button
            size="sm"
            variant="ghost"
            className="-ml-1.5 h-7 px-1.5 text-sm font-medium"
            onClick={steps.onBack}
          >
            <IconArrowLeft className="size-3.5" aria-hidden />
            {PREVIEW_COMMENTS_COPY.back}
          </Button>
        ) : null}
        <div className="ml-auto flex items-center gap-1">
          {steps ? (
            <>
              <Button
                size="icon-sm"
                variant="ghost"
                className="sm:size-6"
                aria-label={PREVIEW_COMMENTS_COPY.previousThread}
                disabled={steps.previous === null}
                onClick={() => steps.previous && steps.onStep(steps.previous)}
              >
                <IconChevronUp size={14} aria-hidden />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                className="sm:size-6"
                aria-label={PREVIEW_COMMENTS_COPY.nextThread}
                disabled={steps.next === null}
                onClick={() => steps.next && steps.onStep(steps.next)}
              >
                <IconChevronDown size={14} aria-hidden />
              </Button>
            </>
          ) : null}
          <Button
            size="icon-sm"
            variant="ghost"
            className="sm:size-6"
            aria-label={PREVIEW_COMMENTS_COPY.close}
            onClick={onClose}
          >
            <IconX size={14} aria-hidden />
          </Button>
        </div>
      </div>
      <div className="scrollbar scroll-fade flex flex-1 flex-col gap-3 overflow-y-auto p-3">
        <div>
          <PostHeader
            avatar={<InitialsAvatar initials={previewAuthorInitials(comment.author)} />}
            name={comment.author}
            at={comment.timestamp}
          />
          <MentionText
            text={withEvaMentionToken(comment.feedback)}
            className="mt-1.5 whitespace-pre-wrap break-words text-sm"
          />
          <CommentImages comment={comment} />
          <DetachedNote detached={detached} />
          <PageCard
            comment={comment}
            onOpen={onOpenPage ? () => onOpenPage(comment) : undefined}
          />
          <CommentReply comment={comment} />
          <ResolvedNote comment={comment} />
          <div className="mt-1.5 -ml-2 flex">
            <ResolveButton comment={comment} />
          </div>
        </div>
        {replies?.map((post) => (
          <div key={post.id}>
            <PostHeader
              avatar={
                post.eva ? (
                  <IconEva title="Eva" size={20} />
                ) : (
                  <InitialsAvatar initials={previewAuthorInitials(post.author)} />
                )
              }
              name={post.author}
              at={post.timestamp}
            />
            {post.working ? (
              <p className="mt-1 flex items-center gap-1.5 pl-7 text-xs text-muted-foreground">
                <span className="size-1.5 animate-pulse rounded-full bg-primary" />
                {PREVIEW_COMMENTS_COPY.working}
              </p>
            ) : (
              <>
                <MentionText
                  text={post.text}
                  className="mt-1 whitespace-pre-wrap break-words pl-7 text-sm"
                />
                <CommentAttachments
                  attachments={post.attachments}
                  className="mt-2 mb-0 pl-7"
                />
              </>
            )}
          </div>
        ))}
      </div>
      <div className="p-3 pt-0">
        <ReplyComposer
          key={comment.id}
          placeholder={PREVIEW_COMMENTS_COPY.threadReplyPlaceholder}
          onSend={(content, attachments) =>
            reply({ id: comment.id, content, attachments })
          }
        />
      </div>
    </>
  );
}

function PostHeader({
  avatar,
  name,
  at,
}: {
  avatar: ReactNode;
  name: string;
  at: number;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 text-2xs text-muted-foreground">
      {avatar}
      <span className="min-w-0 truncate text-xs font-medium text-foreground">
        {name}
      </span>
      <span className="shrink-0 tabular-nums">{compactRelativeTime(at)}</span>
    </div>
  );
}

function PageCard({
  comment,
  onOpen,
}: {
  comment: MessageComment;
  onOpen: (() => void) | undefined;
}) {
  const body = (
    <>
      <IconWorld className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="flex min-w-0 flex-col">
        {comment.pageTitle ? (
          <span className="truncate text-xs font-medium">{comment.pageTitle}</span>
        ) : null}
        <span className="truncate font-mono text-2xs text-muted-foreground">
          {comment.pagePath}
        </span>
      </span>
    </>
  );
  const className =
    "mt-2 flex w-full min-w-0 items-center gap-2 rounded-control bg-surface-secondary px-2 py-1.5 text-left";
  if (!onOpen) return <div className={className}>{body}</div>;
  return (
    // design-check-ignore-next-line — a two-line page card; Button forces one line
    <button
      type="button"
      onClick={onOpen}
      aria-label={PREVIEW_COMMENTS_COPY.pageCard(comment.pagePath)}
      className={`${className} transition-colors hover:bg-accent-soft`}
    >
      {body}
    </button>
  );
}
