import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import {
  cn,
  CollapsibleUserMessageBody,
  formatModelDisplayLabel,
  Message as AIMessage,
  MessageContent,
  toast,
  tokenTransition,
  ProviderIcon,
  Markdown,
} from "@vvedantb/ui";
import type { ReactNode } from "react";
import { AnimatePresence, m } from "motion/react";
import { CHAT_MARKDOWN_COMPONENTS } from "@/lib/components/chat/ChatMarkdownLink";
import {
  isSystemSentMessage,
  messageAttachments,
  previewCommentAttachments,
} from "@eva/shared";
import {
  previewCommentDisplay,
  type PreviewCommentDisplay,
} from "@eva/shared/previewAnnotationDisplay";
import { PreviewCommentPage } from "@/lib/components/chat/PreviewCommentPage";
import { formatMessageMeta } from "@eva/shared/dayLabel";
import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import {
  api,
  findAIModelOption,
  getReasoningLevelLabel,
  type Id,
} from "@eva/backend";
import { AgentMedia } from "@/lib/components/AgentMedia";
import { ReviewCommentMessage } from "@/lib/components/chat/ReviewCommentMessage";
import type { FeedbackSentiment } from "@eva/shared/chatFeedback";
import { canReactTo } from "@eva/shared/messageReactions";
import { useMessageReactions } from "@eva/shared/messageReactionMutations";
import { MessageReactions } from "@/lib/components/chat/MessageReactions";
import { messageMenuLabel } from "@eva/shared/messageMenu";
import { isPlainTextReply } from "@eva/shared/evaReply";
import {
  ChatMessageContextMenu,
  type ChatMessageActionItem,
} from "@/lib/components/chat/ChatMessageContextMenu";
import {
  useTurnCheckpointActions,
  type TurnCheckpointContext,
} from "@/lib/components/chat/_components/useTurnCheckpointActions";
import {
  StreamingActivityDisplay,
  ActivityLogDisplay,
} from "@/lib/components/StreamingActivityDisplay";
import { SystemAlertMessage } from "@/lib/components/SystemAlertMessage";
import { UserMessageAttachments } from "@/lib/components/chat/imageAttachments";
import { IconEva } from "@vvedantb/ui/brand";
import {
  IconGitFork,
  IconMessages,
  IconLink,
  IconQuote,
  IconPlayerStop,
} from "@tabler/icons-react";
import {
  copyMessageLink,
  useShowMessage,
} from "@/lib/components/chat/messageLink";
import { QuoteCard } from "@/lib/components/chat/QuoteCard";
import { UserMessageAvatar } from "@/lib/components/UserMessageAvatar";
import type { TaskThread, UserInitialsFields } from "@eva/shared";
import type {
  BubbleChat,
  ChatBodyMessage,
  ChatRepo,
} from "@/lib/components/chat/chatBodyUtils";
import {
  collectQuestionSteps,
  getAssistantTurnState,
  stripErrorPrefix,
  turnErrorTitle as getTurnErrorTitle,
} from "@/lib/components/chat/chatBodyUtils";
import { AssistantQuestionCards } from "@/lib/components/chat/_components/AssistantQuestionCards";
import { ScopeCheckChip } from "@/lib/components/chat/_components/ScopeCheckChip";
import { parseActivitySteps } from "@eva/shared/parseActivitySteps";
import { TurnErrorNotice } from "@/lib/components/chat/TurnErrorNotice";
import { ThreadSummary } from "@/lib/components/chat/replies/ThreadSummary";
import { PreviewCommentContent } from "@/lib/components/previewComments/PreviewCommentContent";
import {
  ForwardedAttachments,
  ForwardedTaskMedia,
  SystemLines,
  TaskThreadLine,
} from "@/lib/components/chat/UpdateFold";
import {
  EvaReplyFrame,
  EvaTeammateTurn,
  OWN_BUBBLE_CLASS,
  type SenderModel,
  TeammateBubbleRow,
  TeammateName,
  BUBBLE_PADDING_STYLE,
  TINTED_BUBBLE_CLASS,
  USER_BUBBLE_CLASS,
} from "@/lib/components/chat/MessageBubble";

const EVA_ICON = <IconEva title="Eva" size={20} />;

function turnSenderModel(
  model: string | undefined,
  reasoningLevel: string | undefined,
  account: string | undefined,
): SenderModel | undefined {
  const option = model ? findAIModelOption(model) : undefined;
  if (!option) return undefined;
  const label = [
    formatModelDisplayLabel(option.provider, option.label),
    reasoningLevel ? getReasoningLevelLabel(reasoningLevel) : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(" · ");
  return { label, account, provider: option.provider };
}

function MessageMetaLine({
  message,
  model,
}: {
  message: ChatBodyMessage;
  model: ReturnType<typeof turnSenderModel>;
}) {
  const time = formatMessageMeta(
    message.timestamp,
    message.role === "assistant" ? message.finishedAt : undefined,
  );
  const parts = model ? [model.label, model.account] : [];
  return (
    <>
      {model ? <ProviderIcon provider={model.provider} size={12} /> : null}
      <span className="min-w-0 truncate">
        {[...parts, time].filter((part) => part !== undefined).join(" · ")}
      </span>
    </>
  );
}

interface ChatMessageProps {
  message: ChatBodyMessage;
  updateFold?: ChatBodyMessage[];
  taskThread?: TaskThread<ChatBodyMessage>;
  animateIn?: boolean;
  repo?: ChatRepo;
  showScopeCheck?: boolean;
  isOtherUser?: boolean;
  senderFirstName?: string;
  sender?: UserInitialsFields;
  bubbleChat?: BubbleChat;
  joinsNext?: boolean;
  joinsPrevious?: boolean;
  isHandoffBoundary?: boolean;
  turnModel?: string;
  turnReasoningLevel?: string;
  turnCredentialSourceLabel?: string;
  streamingActivity?: string;
  streamingContent?: string;
  onOpenFile?: (path: string) => void;
  onViewDiff?: (repoRelativePath?: string) => void;
  sandboxRunning?: boolean;
  turnCheckpoint?: TurnCheckpointContext;
  citeHighlight?: boolean;
  linkHighlight?: boolean;
  onFork?: (messageId: string) => void;
  onQuoteReply?: (message: ChatBodyMessage) => void;
  onReply?: (messageId: string) => void;
  onRetryTurn?: (
    content: string,
    attachmentStorageIds?: Id<"_storage">[],
  ) => void;
  precedingUser?: {
    content: string;
    attachmentStorageIds?: Id<"_storage">[];
  };
  belowContent?: ReactNode;
  artifacts?: ReactNode;
  canRate?: boolean;
  feedbackSentiment?: FeedbackSentiment;
  feedbackComment?: string;
}

export function ChatMessage({
  message,
  updateFold,
  taskThread,
  animateIn = true,
  repo,
  showScopeCheck = false,
  isOtherUser = false,
  senderFirstName,
  sender,
  bubbleChat,
  joinsNext = false,
  joinsPrevious = false,
  isHandoffBoundary = false,
  turnModel,
  turnReasoningLevel,
  turnCredentialSourceLabel,
  streamingActivity,
  streamingContent,
  onOpenFile,
  onViewDiff,
  sandboxRunning,
  turnCheckpoint,
  citeHighlight = false,
  linkHighlight = false,
  onFork,
  onQuoteReply,
  onReply,
  onRetryTurn,
  precedingUser,
  belowContent,
  artifacts,
  canRate = false,
  feedbackSentiment,
  feedbackComment,
}: ChatMessageProps) {
  const rateTurn = useMutation(api.feedback.rateTurn);
  const viewerId = useQuery(api.auth.me) ?? undefined;
  const reactionsFor = useMessageReactions(viewerId, () =>
    toast.error("Could not save the reaction"),
  );
  const checkpoint = useTurnCheckpointActions({
    message,
    context: turnCheckpoint,
    sandboxRunning: sandboxRunning === true,
  });
  if (message.isSystemAlert) {
    return (
      <SystemAlertMessage
        content={message.content ?? ""}
        errorDetail={message.errorDetail}
        alertTone={message.alertTone}
        timestamp={message.timestamp}
      />
    );
  }

  const turnState = getAssistantTurnState(message);
  const copySource = turnCopySource(message.content, streamingContent);
  const streaming = turnState.isStreamingPlaceholder;
  const rowActions = [
    streaming ? undefined : buildLinkAction(message._id),
    buildForkAction(onFork, message._id),
    streaming ? undefined : buildQuoteReplyAction(onQuoteReply, message),
    streaming ? undefined : buildReplyAction(onReply, message._id),
    ...checkpoint.items,
  ].filter((action): action is ChatMessageActionItem => action !== undefined);
  const rating =
    message.role === "assistant" && canRate && !streaming
      ? {
          sentiment: feedbackSentiment,
          comment: feedbackComment,
          onRate: (
            sentiment: FeedbackSentiment | null,
            comment?: string,
          ) =>
            rateTurn({
              messageId: message._id,
              sentiment,
              ...(comment !== undefined ? { comment } : {}),
            }),
        }
      : undefined;
  const reactions =
    canReactTo(message) && !streaming
      ? reactionsFor(message._id, message.reactions)
      : undefined;
  const hasReactions = reactions !== undefined && reactions.groups.length > 0;
  const threadControl =
    onReply && (message.replyCount ?? 0) > 0 ? (
      <ThreadSummary
        rootId={message._id}
        replyCount={message.replyCount ?? 0}
        replierIds={message.replierIds ?? []}
        lastReplyAt={message.lastReplyAt}
        showAnswer={message.annotation !== undefined}
        onOpen={() => onReply(message._id)}
      />
    ) : null;
  const systemSent = isSystemSentMessage(message);
  const evaTeammate =
    message.role === "assistant" &&
    bubbleChat !== "ave" &&
    !systemSent &&
    !streaming &&
    isPlainTextReply({
      content: message.content,
      activityLog: message.activityLog,
      errorType: message.errorType,
      hasMedia: (message.media?.length ?? 0) > 0,
      hasCards:
        belowContent !== undefined ||
        artifacts !== undefined ||
        (showScopeCheck && message.scopeCheck !== undefined),
    });
  const sideTurn = isOtherUser || evaTeammate;
  const senderModel =
    message.role === "assistant"
      ? turnSenderModel(
          turnModel,
          turnReasoningLevel,
          turnCredentialSourceLabel,
        )
      : undefined;

  return (
    <>
      <ChatMessageContextMenu
        content={copySource}
        extraItems={rowActions}
        rating={rating}
        reactions={reactions}
        meta={
          streaming ? undefined : (
            <MessageMetaLine message={message} model={senderModel} />
          )
        }
      >
        <m.div
          data-message-id={message._id}
          initial={animateIn ? { opacity: 0, y: 10 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={tokenTransition.fast}
          className={cn(
            citeHighlight && "rounded-md ring-2 ring-primary/50",
            linkHighlight && "rounded-md t-anchor-flash",
          )}
        >
          {systemSent ? (
            <SystemSentTurn
              message={message}
              updateFold={updateFold}
              taskThread={taskThread}
              belowContent={belowContent}
              artifacts={artifacts}
            />
          ) : (
            <AIMessage
              from={evaTeammate ? "user" : message.role}
              className={
                sideTurn ? "ml-0 mr-auto justify-start gap-1.5" : undefined
              }
            >
              {message.role === "user" ? (
                <UserTurn
                  message={message}
                  repo={repo}
                  isOtherUser={isOtherUser}
                  senderFirstName={senderFirstName}
                  sender={sender}
                  joinsNext={joinsNext}
                  isHandoffBoundary={isHandoffBoundary}
                  belowContent={belowContent}
                  artifacts={artifacts}
                  bubble={bubbleChat}
                />
              ) : evaTeammate ? (
                <EvaTeammateTurn
                  showName={!joinsPrevious}
                  joinsNext={joinsNext}
                  capWidth={bubbleChat !== undefined}
                  at={message.timestamp}
                  model={senderModel}
                >
                  <PlainReplyBody message={message} />
                </EvaTeammateTurn>
              ) : (
                <AssistantTurn
                  message={message}
                  turnState={turnState}
                  showScopeCheck={showScopeCheck}
                  bubble={bubbleChat}
                  joinsPrevious={joinsPrevious}
                  joinsNext={joinsNext}
                  turnModel={turnModel}
                  senderModel={senderModel}
                  streamingActivity={streamingActivity}
                  streamingContent={streamingContent}
                  onOpenFile={onOpenFile}
                  onViewDiff={onViewDiff}
                  onRetryTurn={onRetryTurn}
                  precedingUser={precedingUser}
                  belowContent={belowContent}
                  artifacts={artifacts}
                />
              )}
            </AIMessage>
          )}
          {threadControl || hasReactions ? (
            <div
              className={cn(
                "mt-1 flex flex-wrap items-center gap-2",
                systemSent
                  ? "justify-center"
                  : message.role === "user" && !isOtherUser
                    ? "justify-end"
                    : cn(
                        "justify-start",
                        (sideTurn || bubbleChat) && "pl-8",
                      ),
              )}
            >
              {reactions ? <MessageReactions reactions={reactions} /> : null}
              {threadControl}
            </div>
          ) : null}
        </m.div>
      </ChatMessageContextMenu>
      {checkpoint.dialogs}
    </>
  );
}

function turnCopySource(content: string, streamingContent?: string): string {
  return content.trim().length > 0 ? content : (streamingContent ?? "");
}

function buildForkAction(
  onFork: ChatMessageProps["onFork"],
  messageId: ChatBodyMessage["_id"],
): ChatMessageActionItem | undefined {
  return onFork
    ? {
        key: "fork",
        label: messageMenuLabel("fork"),
        icon: <IconGitFork className="size-4" />,
        onClick: () => onFork(messageId),
      }
    : undefined;
}

function buildQuoteReplyAction(
  onQuoteReply: ChatMessageProps["onQuoteReply"],
  message: ChatBodyMessage,
): ChatMessageActionItem | undefined {
  return onQuoteReply
    ? {
        key: "quote-reply",
        label: messageMenuLabel("quote-reply"),
        icon: <IconQuote className="size-4" />,
        onClick: () => onQuoteReply(message),
        movesFocus: true,
      }
    : undefined;
}

function buildReplyAction(
  onReply: ChatMessageProps["onReply"],
  messageId: ChatBodyMessage["_id"],
): ChatMessageActionItem | undefined {
  return onReply
    ? {
        key: "reply",
        label: messageMenuLabel("reply"),
        icon: <IconMessages className="size-4" />,
        onClick: () => onReply(messageId),
      }
    : undefined;
}

function buildLinkAction(
  messageId: ChatBodyMessage["_id"],
): ChatMessageActionItem {
  return {
    key: "copy-link",
    label: messageMenuLabel("copy-link"),
    icon: <IconLink className="size-4" />,
    onClick: () => copyMessageLink(messageId),
  };
}

function SystemSentTurn({
  message,
  updateFold,
  taskThread,
  belowContent,
  artifacts,
}: {
  message: ChatBodyMessage;
  updateFold?: ChatBodyMessage[];
  taskThread?: TaskThread<ChatBodyMessage>;
  belowContent?: ReactNode;
  artifacts?: ReactNode;
}) {
  const rows = taskThread?.rows ?? updateFold ?? [message];
  return (
    <div className="flex w-full flex-col gap-2">
      {taskThread ? (
        <TaskThreadLine thread={taskThread} />
      ) : (
        <SystemLines rows={rows} />
      )}
      <ForwardedTaskMedia messages={rows} />
      <ForwardedAttachments messages={rows} />
      {belowContent}
      {artifacts}
    </div>
  );
}

function UserTurn({
  message,
  repo,
  isOtherUser,
  senderFirstName,
  sender,
  joinsNext,
  isHandoffBoundary,
  belowContent,
  artifacts,
  bubble,
}: {
  joinsNext: boolean;
  message: ChatBodyMessage;
  repo?: ChatRepo;
  isOtherUser: boolean;
  senderFirstName?: string;
  sender?: UserInitialsFields;
  isHandoffBoundary: boolean;
  belowContent?: ReactNode;
  artifacts?: ReactNode;
  bubble: BubbleChat | undefined;
}) {
  const comment = previewCommentDisplay(message);
  return (
    <div
      className={cn(
        "flex flex-col gap-0.5",
        isOtherUser ? "items-start" : "items-end",
      )}
    >
      {isOtherUser && senderFirstName ? (
        <TeammateName name={senderFirstName} pii at={message.timestamp} />
      ) : null}
      <UserTurnBubble
        message={message}
        comment={comment}
        repo={repo}
        isOtherUser={isOtherUser}
        sender={sender}
        joinsNext={joinsNext}
        bubble={bubble}
      />
      {isHandoffBoundary && message.model !== undefined ? (
        <HandoffModelChip
          model={message.model}
          className={isOtherUser ? "ml-8" : undefined}
        />
      ) : null}
      {belowContent ? (
        <div className="mt-1 flex w-full flex-col gap-2">{belowContent}</div>
      ) : null}
      {artifacts ? (
        <div className="mt-1 flex w-full flex-col gap-2">{artifacts}</div>
      ) : null}
    </div>
  );
}

function UserTurnBubble({
  message,
  comment,
  repo,
  isOtherUser,
  sender,
  joinsNext,
  bubble,
}: {
  message: ChatBodyMessage;
  comment: PreviewCommentDisplay | null;
  repo?: ChatRepo;
  isOtherUser: boolean;
  sender?: UserInitialsFields;
  joinsNext: boolean;
  bubble: BubbleChat | undefined;
}) {
  const body =
    comment === null ? (
      <UserMessageBody message={message} repo={repo} />
    ) : (
      <PreviewCommentContent
        page={<PreviewCommentPage messageId={message._id} comment={comment} />}
        text={<UserMessageText text={comment.text} repo={repo} />}
        attachments={
          <UserMessageAttachments
            attachments={previewCommentAttachments(message)}
            className="mt-2 mb-0"
          />
        }
      />
    );
  const content = isOtherUser ? (
    <TeammateBubbleRow
      avatar={
        <UserMessageAvatar
          userId={message.userId}
          user={sender}
          size="chat"
        />
      }
      joinsNext={joinsNext}
    >
      {body}
    </TeammateBubbleRow>
  ) : (
    <div className="flex min-w-0 max-w-full items-end gap-2">
      <MessageContent
        className={cn(USER_BUBBLE_CLASS, OWN_BUBBLE_CLASS)}
        style={BUBBLE_PADDING_STYLE}
      >
        {body}
      </MessageContent>
    </div>
  );
  return bubble ? (
    <div className="min-w-0 max-w-[70%]">{content}</div>
  ) : (
    content
  );
}

interface AssistantTurnProps {
  message: ChatBodyMessage;
  turnState: ReturnType<typeof getAssistantTurnState>;
  showScopeCheck: boolean;
  bubble: BubbleChat | undefined;
  joinsPrevious: boolean;
  joinsNext: boolean;
  turnModel?: string;
  senderModel?: SenderModel;
  streamingActivity?: string;
  streamingContent?: string;
  onOpenFile?: (path: string) => void;
  onViewDiff?: (repoRelativePath?: string) => void;
  onRetryTurn?: ChatMessageProps["onRetryTurn"];
  precedingUser?: ChatMessageProps["precedingUser"];
  belowContent?: ReactNode;
  artifacts?: ReactNode;
}

function AssistantTurn({
  message,
  turnState,
  showScopeCheck,
  bubble,
  joinsPrevious,
  joinsNext,
  turnModel,
  senderModel,
  streamingActivity,
  streamingContent,
  onOpenFile,
  onViewDiff,
  onRetryTurn,
  precedingUser,
  belowContent,
  artifacts,
}: AssistantTurnProps) {
  const simpleSandboxTabs = useSimpleViewPart("sandboxTabs");
  const turnErrorTitle = getTurnErrorTitle({
    errorType: message.errorType,
    turnModel,
    messageModel: message.model,
  });
  return (
    <>
      <AssistantTurnContent
        bubble={bubble}
        senderModel={senderModel}
        joinsPrevious={joinsPrevious}
        joinsNext={joinsNext}
        message={message}
        turnState={turnState}
        streamingActivity={streamingActivity}
        streamingContent={streamingContent}
        onOpenFile={onOpenFile}
        onRetryTurn={onRetryTurn}
        precedingUser={precedingUser}
        turnErrorTitle={turnErrorTitle}
      />
      {artifacts ? (
        <div className="mt-1 flex flex-col gap-2">{artifacts}</div>
      ) : null}
      {showScopeCheck && message.scopeCheck ? (
        <div className="mt-1">
          <ScopeCheckChip
            check={message.scopeCheck}
            {...(!simpleSandboxTabs && onViewDiff ? { onViewDiff } : {})}
          />
        </div>
      ) : null}
      {belowContent ? (
        <div className="mt-2 flex flex-col gap-2">{belowContent}</div>
      ) : null}
    </>
  );
}

function AssistantTurnContent({
  message,
  turnState,
  streamingActivity,
  streamingContent,
  onOpenFile,
  onRetryTurn,
  precedingUser,
  turnErrorTitle,
  bubble,
  joinsPrevious,
  joinsNext,
  senderModel,
}: Omit<
  AssistantTurnProps,
  "showScopeCheck" | "turnModel" | "artifacts" | "belowContent"
> & {
  turnErrorTitle: string | null;
}) {
  const simpleChatActivity = useSimpleViewPart("chatActivity");
  const { isStreamingPlaceholder, questionSteps } = turnState;
  const streamingSteps = isStreamingPlaceholder
    ? (parseActivitySteps(streamingActivity) ?? [])
    : [];
  const streamingQuestionSteps = collectQuestionSteps(streamingSteps);
  const streamingTextIsInline =
    !simpleChatActivity && streamingSteps.some((step) => step.type === "response");

  const mediaEntries = message.media ?? [];

  const content = (
    <MessageContent
      className={bubble ? TINTED_BUBBLE_CLASS : "px-1 py-2"}
      style={bubble ? BUBBLE_PADDING_STYLE : undefined}
    >
      {isStreamingPlaceholder && bubble ? (
        <AssistantQuestionCards steps={streamingQuestionSteps} />
      ) : isStreamingPlaceholder ? (
        <>
          <StreamingActivityDisplay
            activity={streamingActivity}
            name="Eva"
            startedAt={message.timestamp}
            onOpenFile={onOpenFile}
          />
          {simpleChatActivity ? (
            <AssistantQuestionCards steps={streamingQuestionSteps} />
          ) : null}
          {streamingContent && !streamingTextIsInline ? (
            <div data-assistant-cite-source={message._id}>
              <Markdown
                className="mt-2"
                mode="streaming"
                components={CHAT_MARKDOWN_COMPONENTS}
              >
                {streamingContent}
              </Markdown>
            </div>
          ) : null}
        </>
      ) : (
        <>
          {message.replyQuote ? <ReplyQuote quote={message.replyQuote} /> : null}
          {message.activityLog && !bubble && (
            <ActivityLogDisplay
              activityLog={message.activityLog}
              messageId={message._id}
              name="Eva"
              icon={EVA_ICON}
              startedAt={message.timestamp}
              finishedAt={message.finishedAt}
              onOpenFile={onOpenFile}
            />
          )}
          {bubble || simpleChatActivity ? (
            <AssistantQuestionCards steps={questionSteps} />
          ) : null}
          <AssistantTurnOutcome
            message={message}
            turnErrorTitle={turnErrorTitle}
            onRetryTurn={onRetryTurn}
            precedingUser={precedingUser}
          />
          <AgentMedia entries={mediaEntries} />
        </>
      )}
    </MessageContent>
  );

  return bubble === "coordinator" ? (
    <EvaReplyFrame
      showName={!joinsPrevious}
      showAvatar={!joinsNext}
      at={message.timestamp}
      model={senderModel}
    >
      {content}
    </EvaReplyFrame>
  ) : bubble ? (
    <div className="w-full min-w-0">
      <div className="min-w-0 w-fit max-w-full">{content}</div>
    </div>
  ) : (
    content
  );
}

function PlainReplyBody({ message }: { message: ChatBodyMessage }) {
  return (
    <div data-assistant-cite-source={message._id}>
      {message.replyQuote ? <ReplyQuote quote={message.replyQuote} /> : null}
      <Markdown mode="static" components={CHAT_MARKDOWN_COMPONENTS}>
        {message.content}
      </Markdown>
      {message.stopped ? (
        <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          <IconPlayerStop size={12} />
          Stopped
        </p>
      ) : null}
    </div>
  );
}

function ReplyQuote({ quote }: { quote: { messageId: string; text: string } }) {
  const showMessage = useShowMessage();
  return (
    <div className="mb-2">
      <QuoteCard
        text={quote.text}
        lines={2}
        onShow={() => showMessage(quote.messageId)}
      />
    </div>
  );
}

function AssistantTurnOutcome({
  message,
  turnErrorTitle,
  onRetryTurn,
  precedingUser,
}: {
  message: ChatBodyMessage;
  turnErrorTitle: string | null;
  onRetryTurn?: ChatMessageProps["onRetryTurn"];
  precedingUser?: ChatMessageProps["precedingUser"];
}) {
  const retryAction =
    onRetryTurn && precedingUser
      ? {
          label: "Retry",
          onClick: () =>
            onRetryTurn(
              precedingUser.content,
              precedingUser.attachmentStorageIds,
            ),
        }
      : null;

  return (
    <AnimatePresence mode="wait" initial={false}>
      {turnErrorTitle !== null ? (
        <m.div
          key="turn-error"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={tokenTransition.fast}
        >
          <TurnErrorNotice
            title={turnErrorTitle}
            detail={stripErrorPrefix(message.content)}
            {...(retryAction ? { action: retryAction } : {})}
          />
        </m.div>
      ) : (
        <m.div
          key="turn-content"
          data-assistant-cite-source={message._id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={tokenTransition.fast}
        >
          <Markdown mode="static" components={CHAT_MARKDOWN_COMPONENTS}>
            {message.content}
          </Markdown>
          {message.stopped ? (
            <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              <IconPlayerStop size={12} />
              Stopped
            </p>
          ) : null}
        </m.div>
      )}
    </AnimatePresence>
  );
}

function UserMessageBody({
  message,
  repo,
}: {
  message: ChatBodyMessage;
  repo?: ChatRepo;
}) {
  return (
    <>
      <UserMessageAttachments attachments={messageAttachments(message)} />
      {message.content ? (
        <UserMessageText text={message.content} repo={repo} />
      ) : null}
    </>
  );
}

function UserMessageText({ text, repo }: { text: string; repo?: ChatRepo }) {
  return (
    <CollapsibleUserMessageBody text={text}>
      <ReviewCommentMessage text={text} repo={repo} />
    </CollapsibleUserMessageBody>
  );
}

function HandoffModelChip({
  model,
  className,
}: {
  model: string;
  className?: string;
}) {
  const option = findAIModelOption(model);
  return (
    <m.span
      className={cn(
        "inline-flex items-center gap-1 rounded-md bg-surface-secondary px-1.5 py-0.5 text-3xs font-medium leading-none text-muted-foreground",
        className,
      )}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={tokenTransition.fast}
    >
      <ProviderIcon provider={option.provider} size={10} />
      {formatModelDisplayLabel(option.provider, option.label)}
    </m.span>
  );
}
