import { useTransition } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import { useThreadReadState } from "@eva/shared/chatReadState";
import { withEvaMentionToken } from "@eva/shared/evaMention";
import { PREVIEW_COMMENTS_COPY } from "@eva/shared/previewComments";
import {
  Button,
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@vvedantb/ui";
import {
  IconArrowLeft,
  IconChevronDown,
  IconChevronUp,
  IconLink,
  IconWorld,
  IconX,
} from "@tabler/icons-react";
import { WorkingBubble } from "@/lib/components/chat/TypingIndicator";
import { MentionText } from "@/lib/components/mentions";
import { ReplyComposer } from "@/lib/components/chat/replies/ReplyComposer";
import { CommentPost, commentMenuItems } from "@/lib/components/comments/CommentPost";
import { ChatInlineQuestion } from "@/lib/components/chat/ChatQuestionDock";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { PreviewPostMarkdown } from "./PreviewPostMarkdown";
import { messageMenuLabel } from "@eva/shared/messageMenu";
import { copyLink } from "@/lib/utils/copyLink";
import { ChatMessageScroll } from "@/lib/components/chat/ChatMessageScroll";
import {
  CommentAttachments,
  CommentImages,
  DetachedNote,
  ResolveButton,
  ResolvedNote,
  ViewButton,
  previewCommentHref,
  type PreviewComment,
  type PreviewCommentLinks,
} from "./PreviewCommentCard";

type MessageComment = Extract<PreviewComment, { kind: "message" }>;

export function PreviewCommentThread({
  repoId,
  comment,
  detached,
  links,
  linkedReplyId,
  previous,
  next,
  onBack,
  onStep,
  onView,
  onOpenPage,
  onClose,
}: {
  repoId: Id<"githubRepos"> | undefined;
  comment: MessageComment;
  detached: boolean;
  links: PreviewCommentLinks | undefined;
  linkedReplyId?: string;
  previous: string | null;
  next: string | null;
  onBack: () => void;
  onStep: (id: string) => void;
  onView: ((comment: PreviewComment) => void) | undefined;
  onOpenPage: ((comment: MessageComment) => void) | undefined;
  onClose: () => void;
}) {
  const replies = useQuery(api.previewComments.thread, { id: comment.id });
  const reply = useMutation(api.previewComments.reply);
  useThreadReadState({ rootId: comment.id, active: true, evaUnread: comment.unread });
  const linkHref = previewCommentHref(links, comment.id);
  return (
    <>
      <div
        data-drawer-drag
        className="flex cursor-grab touch-none items-center gap-1 px-3 pt-2 pb-1 active:cursor-grabbing"
      >
        <Button
          size="sm"
          variant="ghost"
          className="-ml-1.5 h-7 px-1.5 text-sm font-medium"
          onClick={onBack}
        >
          <IconArrowLeft className="size-3.5" aria-hidden />
          {PREVIEW_COMMENTS_COPY.back}
        </Button>
        <div className="ml-auto flex items-center gap-1">
          {linkHref ? (
            <Button
              size="icon-sm"
              variant="ghost"
              className="sm:size-6"
              aria-label={messageMenuLabel("copy-link")}
              onClick={() => copyLink(linkHref)}
            >
              <IconLink size={14} aria-hidden />
            </Button>
          ) : null}
          <ResolveButton comment={comment} />
          <Button
            size="icon-sm"
            variant="ghost"
            className="sm:size-6"
            aria-label={PREVIEW_COMMENTS_COPY.previousThread}
            disabled={previous === null}
            onClick={() => previous && onStep(previous)}
          >
            <IconChevronUp size={14} aria-hidden />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            className="sm:size-6"
            aria-label={PREVIEW_COMMENTS_COPY.nextThread}
            disabled={next === null}
            onClick={() => next && onStep(next)}
          >
            <IconChevronDown size={14} aria-hidden />
          </Button>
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
      <Conversation className="min-h-0 flex-1" initial={false} resize="instant">
        <ConversationContent
          className="gap-3 p-3"
          scrollClassName="scrollbar scroll-fade"
        >
        <CommentPost
          author={{ kind: "person", name: comment.author }}
          at={comment.timestamp}
          content={comment.feedback}
          menuItems={commentMenuItems({ linkHref })}
        >
          <MentionText
            text={withEvaMentionToken(comment.feedback)}
            className="whitespace-pre-wrap break-words text-sm"
          />
          <CommentImages comment={comment} />
          <DetachedNote detached={detached} />
          <PageCard
            comment={comment}
            onOpen={onOpenPage ? () => onOpenPage(comment) : undefined}
          />
          <ResolvedNote comment={comment} />
          {onView ? (
            <div className="mt-1.5 flex">
              <ViewButton comment={comment} onView={onView} />
            </div>
          ) : null}
        </CommentPost>
        {replies?.map((post) => (
          <CommentPost
            key={post.id}
            author={post.eva ? { kind: "eva" } : { kind: "person", name: post.author }}
            at={post.timestamp}
            content={post.working ? "" : post.text}
            commentId={post.id}
            className={post.id === linkedReplyId ? "rounded-control t-anchor-flash" : undefined}
            menuItems={commentMenuItems({
              linkHref: previewCommentHref(links, comment.id, post.id),
            })}
          >
            {post.working ? (
              <WorkingBubble label={PREVIEW_COMMENTS_COPY.working} className="ml-7" />
            ) : (
              <>
                {post.eva ? (
                  <PreviewPostMarkdown text={post.text} className="pl-7 text-sm" />
                ) : (
                  <MentionText
                    text={post.text}
                    className="whitespace-pre-wrap break-words pl-7 text-sm"
                  />
                )}
                <CommentAttachments
                  attachments={post.attachments}
                  className="mt-2 mb-0 pl-7"
                />
              </>
            )}
          </CommentPost>
        ))}
        {linkedReplyId && replies?.some((post) => post.id === linkedReplyId) ? (
          <ChatMessageScroll messageId={linkedReplyId} block="center" />
        ) : null}
        <ThreadQuestion commentId={comment.id} />
        </ConversationContent>
        <ConversationScrollButton resetKey={comment.id} />
      </Conversation>
      <div className="p-3 pt-0">
        <ReplyComposer
          key={comment.id}
          repoId={repoId}
          placeholder={PREVIEW_COMMENTS_COPY.threadReplyPlaceholder}
          onSend={(content, attachments) =>
            reply({ id: comment.id, content, attachments })
          }
        />
      </div>
    </>
  );
}

function ThreadQuestion({ commentId }: { commentId: MessageComment["id"] }) {
  const pinned = useQuery(api.previewComments.question, { id: commentId });
  const answerQuestion = useMutation(api.previewComments.answerQuestion);
  const [answering, startAnswer] = useTransition();
  if (!pinned) return null;
  const onAnswer = async (answer: string) => {
    startAnswer(async () => {
      await catchMutationError(
        answerQuestion({ id: commentId, askedAt: pinned.askedAt, answer }),
        PREVIEW_COMMENTS_COPY.answerFailed,
        "preview-comment-answer",
      ).catch(() => {});
    });
  };
  return (
    <div className="pl-7">
      <ChatInlineQuestion
        key={pinned.askedAt}
        questions={pinned.questions}
        onAnswer={onAnswer}
        isLoading={answering}
      />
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
