import { useTransition, type ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import {
  IconArrowLeft,
  IconChevronDown,
  IconChevronUp,
  IconMessages,
  IconX,
} from "@vvedantb/ui/icons";
import {
  Button,
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
  cn,
  toast,
  useDocumentVisible,
} from "@vvedantb/ui";
import { api, type Id } from "@eva/backend";
import { useThreadReadState } from "@eva/shared/chatReadState";
import { useMessageReactions } from "@eva/shared/messageReactionMutations";
import { withEvaMentionToken } from "@eva/shared/evaMention";
import {
  isPreviewCommentCancel,
  PREVIEW_COMMENTS_COPY,
  previewCommentRequest,
  previewCommentStatus,
} from "@eva/shared/previewComments";
import { MessageReactions } from "@/lib/components/chat/MessageReactions";
import { MentionText } from "@/lib/components/mentions";
import { WorkingBubble } from "@/lib/components/chat/TypingIndicator";
import { ChatMessageScroll } from "@/lib/components/chat/ChatMessageScroll";
import { ChatInlineQuestion } from "@/lib/components/chat/ChatQuestionDock";
import { ChatNewDivider } from "@/lib/components/chat/_components/ChatNewDivider";
import { PreviewCommentPage } from "@/lib/components/chat/PreviewCommentPage";
import { ReplyComposer } from "@/lib/components/chat/replies/ReplyComposer";
import { PreviewPostMarkdown } from "@/lib/components/previewComments/PreviewPostMarkdown";
import { PreviewCommentContent } from "@/lib/components/previewComments/PreviewCommentContent";
import {
  CommentAttachments,
  CommentImages,
  DetachedNote,
  ResolveButton,
  ResolvedNote,
  ViewButton,
  type PreviewComment,
} from "@/lib/components/previewComments/PreviewCommentCard";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { CommentPost, commentMenuItems, personAuthor } from "./CommentPost";

type Thread = NonNullable<FunctionReturnType<typeof api.threads.posts>>;
type Post = Thread["posts"][number];
type AnswerTarget = FunctionArgs<typeof api.threads.answerQuestion>["target"];

/**
 * Every reply thread, Slack style: the root post, its replies as posts, Eva's
 * open question and a composer. The Replies pane and the preview comments
 * drawer and popover all render threads through this, for chat messages and
 * preview comments alike. A preview comment's root adds its page, snapshot,
 * Resolve and View. The surface owns only `actions` (Follow, copy link) and
 * the drawer's drag handle. `linkHref` links to the thread, or to one reply
 * in it; `linkedReplyId` is the reply such a link opened.
 */
export function ThreadView({
  rootId,
  repoId,
  active,
  linkHref,
  linkedReplyId,
  previous,
  next,
  onStep,
  onBack,
  onClose,
  actions,
  detached = false,
  dragHandle = false,
  onOpenPage,
  onView,
  onDelete,
}: {
  rootId: string;
  repoId: Id<"githubRepos"> | undefined;
  active: boolean;
  linkHref: (replyId?: string) => string | undefined;
  linkedReplyId?: string;
  previous: string | null;
  next: string | null;
  onStep: (rootId: string) => void;
  onBack: () => void;
  onClose?: () => void;
  actions?: ReactNode;
  detached?: boolean;
  dragHandle?: boolean;
  onOpenPage?: (pagePath: string) => void;
  onView?: (comment: PreviewComment) => void;
  onDelete?: (id: PreviewComment["id"]) => void;
}) {
  const thread = useQuery(api.threads.posts, { rootId });
  const reply = useMutation(api.threads.reply);
  const visible = useDocumentVisible();
  const comment = thread?.root.kind === "preview" ? thread.root.comment : undefined;
  const { newSinceAt } = useThreadReadState({
    rootId,
    active: active && visible,
    evaUnread: comment?.unread ?? false,
  });
  const firstNewId =
    newSinceAt === undefined
      ? undefined
      : thread?.posts.find((post) => !post.mine && post.timestamp > newSinceAt)?.id;
  return (
    <>
      <div
        {...(dragHandle ? { "data-drawer-drag": true } : {})}
        className={cn(
          "flex shrink-0 items-center gap-1 px-3 pt-2 pb-1",
          dragHandle && "cursor-grab touch-none active:cursor-grabbing",
        )}
      >
        <Button
          size="sm"
          variant="ghost"
          className="-ml-1.5 mr-auto h-7 px-1.5 text-sm font-medium"
          onClick={onBack}
        >
          <IconArrowLeft className="size-3.5" aria-hidden />
          {PREVIEW_COMMENTS_COPY.back}
        </Button>
        {actions}
        {comment ? <ResolveButton comment={comment} /> : null}
        <HeaderIcon
          label={PREVIEW_COMMENTS_COPY.previousThread}
          disabled={previous === null}
          onClick={() => previous && onStep(previous)}
        >
          <IconChevronUp size={14} aria-hidden />
        </HeaderIcon>
        <HeaderIcon
          label={PREVIEW_COMMENTS_COPY.nextThread}
          disabled={next === null}
          onClick={() => next && onStep(next)}
        >
          <IconChevronDown size={14} aria-hidden />
        </HeaderIcon>
        {onClose ? (
          <HeaderIcon label={PREVIEW_COMMENTS_COPY.close} onClick={onClose}>
            <IconX size={14} aria-hidden />
          </HeaderIcon>
        ) : null}
      </div>
      {thread === null ? (
        <ConversationEmptyState
          icon={<IconMessages className="size-10 text-muted-foreground/60" />}
          title="This message is gone."
        />
      ) : (
        <Conversation className="min-h-0 flex-1" initial={false} resize="instant">
          <ConversationContent className="gap-3 p-3" scrollClassName="scrollbar scroll-fade">
            {thread ? (
              <>
                <RootPost
                  thread={thread}
                  linkHref={linkHref()}
                  detached={detached}
                  onOpenPage={onOpenPage}
                  onView={onView}
                  onDelete={onDelete}
                />
                {thread.posts.map((post) => (
                  <div key={post.id} className="flex flex-col gap-3">
                    {post.id === firstNewId ? <ChatNewDivider /> : null}
                    <ReplyPost
                      post={post}
                      linkHref={linkHref(post.id)}
                      linked={post.id === linkedReplyId}
                    />
                  </div>
                ))}
                {linkedReplyId && thread.posts.some((post) => post.id === linkedReplyId) ? (
                  <ChatMessageScroll key={linkedReplyId} messageId={linkedReplyId} block="center" />
                ) : null}
                <ThreadQuestion rootId={rootId} />
              </>
            ) : null}
          </ConversationContent>
          <ConversationScrollButton resetKey={rootId} />
        </Conversation>
      )}
      {thread?.canReply === false ? null : (
        <div className="shrink-0 p-3 pt-0">
          <ReplyComposer
            key={rootId}
            repoId={repoId}
            secretTarget={repoId ? { repoId, inChat: rootId } : undefined}
            placeholder={PREVIEW_COMMENTS_COPY.threadReplyPlaceholder}
            request={comment ? previewCommentRequest(comment, thread?.posts ?? []) : null}
            onSend={(content, attachments) =>
              reply({ rootId, content, attachments, steer: isPreviewCommentCancel(content) })
            }
          />
        </div>
      )}
    </>
  );
}

function HeaderIcon({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      className="sm:size-6"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function RootPost({
  thread,
  linkHref,
  detached,
  onOpenPage,
  onView,
  onDelete,
}: {
  thread: Thread;
  linkHref: string | undefined;
  detached: boolean;
  onOpenPage: ((pagePath: string) => void) | undefined;
  onView: ((comment: PreviewComment) => void) | undefined;
  onDelete: ((id: PreviewComment["id"]) => void) | undefined;
}) {
  if (thread.root.kind === "chat") {
    return <ChatRootPost post={thread.root.post} linkHref={linkHref} />;
  }
  const { comment } = thread.root;
  return (
    <CommentPost
      author={personAuthor(comment)}
      at={comment.timestamp}
      status={previewCommentStatus(comment)}
      content={comment.feedback}
      menuItems={commentMenuItems({
        linkHref,
        onDelete: comment.canDelete && onDelete ? () => onDelete(comment.id) : undefined,
      })}
    >
      <PreviewCommentContent
        page={
          <PreviewCommentPage
            messageId={comment.id}
            comment={comment}
            {...(onOpenPage ? { onOpen: onOpenPage } : {})}
          />
        }
        text={
          <MentionText
            text={withEvaMentionToken(comment.feedback)}
            className="whitespace-pre-wrap break-words text-sm"
          />
        }
        attachments={<CommentImages comment={comment} />}
      />
      <DetachedNote detached={detached} />
      <ResolvedNote comment={comment} />
      {onView ? (
        <div className="mt-1.5 flex">
          <ViewButton comment={comment} onView={onView} />
        </div>
      ) : null}
    </CommentPost>
  );
}

function usePostReactions(post: Post) {
  const viewerId = useQuery(api.auth.me) ?? undefined;
  return useMessageReactions(viewerId, () =>
    toast.error("Could not save the reaction"),
  )(post.id, post.reactions);
}

function ChatRootPost({
  post,
  linkHref,
}: {
  post: Post;
  linkHref: string | undefined;
}) {
  const reactions = usePostReactions(post);
  return (
    <CommentPost
      author={post.eva ? { kind: "eva" } : personAuthor(post)}
      at={post.timestamp}
      content={post.text}
      menuItems={commentMenuItems({ linkHref })}
      reactions={reactions}
    >
      <PostText post={post} indent={false} />
      <CommentAttachments attachments={post.attachments} className="mt-2 mb-0" />
      <MessageReactions reactions={reactions} className="mt-1.5" />
    </CommentPost>
  );
}

function ReplyPost({
  post,
  linkHref,
  linked,
}: {
  post: Post;
  linkHref: string | undefined;
  linked: boolean;
}) {
  const reactions = usePostReactions(post);
  return (
    <CommentPost
      commentId={post.id}
      className={linked ? "rounded-control t-anchor-flash" : undefined}
      author={post.eva ? { kind: "eva" } : personAuthor(post)}
      at={post.timestamp}
      content={post.working ? "" : post.text}
      menuItems={commentMenuItems({ linkHref })}
      reactions={post.working ? undefined : reactions}
    >
      {post.working && post.text.trim() === "" ? (
        <WorkingBubble label={PREVIEW_COMMENTS_COPY.working} className="ml-7" />
      ) : (
        <>
          <PostText post={post} indent />
          <CommentAttachments attachments={post.attachments} className="mt-2 mb-0 pl-7" />
          <MessageReactions reactions={reactions} className="mt-1.5 pl-7" />
        </>
      )}
    </CommentPost>
  );
}

function PostText({ post, indent }: { post: Post; indent: boolean }) {
  return post.eva ? (
    <PreviewPostMarkdown text={post.text} className={cn("text-sm", indent && "pl-7")} />
  ) : (
    <MentionText
      text={post.text}
      className={cn("whitespace-pre-wrap break-words text-sm", indent && "pl-7")}
    />
  );
}

function ThreadQuestion({ rootId }: { rootId: string }) {
  const question = useQuery(api.threads.question, { rootId });
  const answerQuestion = useMutation(api.threads.answerQuestion);
  const [answering, startAnswer] = useTransition();
  if (!question) return null;
  const send = (target: AnswerTarget, answer: string) =>
    new Promise<void>((resolve) => {
      startAnswer(async () => {
        await catchMutationError(
          answerQuestion({ rootId, target, answer }),
          PREVIEW_COMMENTS_COPY.answerFailed,
          "thread-question-answer",
        ).catch(() => {});
        resolve();
      });
    });
  const asText: AnswerTarget =
    question.kind === "pinned"
      ? { kind: "pinned", askedAt: question.askedAt }
      : { kind: "reply" };
  return (
    <div className="pl-7">
      <ChatInlineQuestion
        questions={question.questions}
        onAnswer={(answer) => send(asText, answer)}
        {...(question.kind === "blocking"
          ? {
              onAnswerStructured: (answers: Record<string, string>) =>
                send({ kind: "blocking", toolUseId: question.toolUseId }, JSON.stringify(answers)),
            }
          : {})}
        isLoading={answering}
      />
    </div>
  );
}
