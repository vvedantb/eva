import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import {
  cn,
  CollapsibleUserMessageBody,
  formatModelDisplayLabel,
  Message as AIMessage,
  MessageContent,
  tokenTransition,
  ProviderIcon,
  Markdown,
} from "@vvedantb/ui";
import { memo, type ReactNode } from "react";
import { AnimatePresence, m } from "motion/react";
import { CHAT_MARKDOWN_COMPONENTS } from "@/lib/components/chat/ChatMarkdownLink";
import {
  AgentSpawnCtaRow,
  deriveAgentSpawnSummary,
} from "@/lib/components/chat/_components/AgentSpawnCtaRow";
import { isSystemSentMessage, messageAttachments } from "@eva/shared";
import { formatMessageMeta } from "@eva/shared/dayLabel";
import { useMutation } from "convex/react";
import {
  api,
  findAIModelOption,
  getReasoningLevelLabel,
  type BackgroundAgentEntry,
  type Id,
} from "@eva/backend";
import { AgentMedia } from "@/lib/components/AgentMedia";
import { EvaSenderRow } from "@/lib/components/chat/EvaSenderRow";
import { ReviewCommentMessage } from "@/lib/components/chat/ReviewCommentMessage";
import { QuietCommentCard } from "@/lib/components/chat/QuietCommentCard";
import type { FeedbackSentiment } from "@eva/shared/chatFeedback";
import { messageMenuLabel } from "@eva/shared/messageMenu";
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
  IconPlayerStop,
} from "@tabler/icons-react";
import { copyMessageLink } from "@/lib/components/chat/messageLink";
import { UserMessageAvatar } from "@/lib/components/UserMessageAvatar";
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
import { ChatUiPanelTabs } from "@/lib/components/chat/generativeUi/ChatUiPanelTabs";
import { ScopeCheckChip } from "@/lib/components/chat/_components/ScopeCheckChip";
import { parseActivitySteps } from "@eva/shared/parseActivitySteps";
import { TurnErrorNotice } from "@/lib/components/chat/TurnErrorNotice";
import { ThreadSummary } from "@/lib/components/chat/replies/ThreadSummary";
import {
  ForwardedTaskMedia,
  SystemLineGroupLine,
  SystemSentLine,
} from "@/lib/components/chat/SystemLineGroupLine";
import type { SystemLineGroup } from "@eva/shared/coordinatorExchange";

const EVA_ICON = <IconEva title="Eva" size={20} />;

function sideBubbleRadius(joinsNext: boolean): string {
  const r = "clamp(0.75rem, var(--radius), 1rem)";
  return joinsNext ? r : `${r} ${r} ${r} 0`;
}

function MessageMetaLine({
  message,
  model,
  reasoningLevel,
  credentialSourceLabel,
}: {
  message: ChatBodyMessage;
  model?: string;
  reasoningLevel?: string;
  credentialSourceLabel?: string;
}) {
  const time = formatMessageMeta(
    message.timestamp,
    message.role === "assistant" ? message.finishedAt : undefined,
  );
  const option = model ? findAIModelOption(model) : undefined;
  const modelParts = option
    ? [
        formatModelDisplayLabel(option.provider, option.label),
        reasoningLevel ? getReasoningLevelLabel(reasoningLevel) : undefined,
        credentialSourceLabel,
      ].filter((part) => part !== undefined)
    : [];
  return (
    <>
      {option ? <ProviderIcon provider={option.provider} size={12} /> : null}
      <span className="min-w-0 truncate">
        {[...modelParts, time].join(" · ")}
      </span>
    </>
  );
}

interface ChatMessageProps {
  message: ChatBodyMessage;
  systemLines?: SystemLineGroup<ChatBodyMessage>;
  animateIn?: boolean;
  repo?: ChatRepo;
  showScopeCheck?: boolean;
  isOtherUser?: boolean;
  senderFirstName?: string;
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
  onOpenAgentsTab?: () => void;
  backgroundAgents?: ReadonlyArray<BackgroundAgentEntry>;
  sandboxRunning?: boolean;
  turnCheckpoint?: TurnCheckpointContext;
  citeHighlight?: boolean;
  linkHighlight?: boolean;
  onFork?: (messageId: string) => void;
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

export const ChatMessage = memo(function ChatMessage({
  message,
  systemLines,
  animateIn = true,
  repo,
  showScopeCheck = false,
  isOtherUser = false,
  senderFirstName,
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
  onOpenAgentsTab,
  backgroundAgents,
  sandboxRunning,
  turnCheckpoint,
  citeHighlight = false,
  linkHighlight = false,
  onFork,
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
  const threadControl =
    onReply && (message.replyCount ?? 0) > 0 ? (
      <ThreadSummary
        rootId={message._id}
        replyCount={message.replyCount ?? 0}
        replierIds={message.replierIds ?? []}
        onOpen={() => onReply(message._id)}
      />
    ) : null;
  const systemSent = isSystemSentMessage(message);
  const { reviewComment } = message;
  if (message.role === "user" && reviewComment && !message.replyTo) {
    return (
      <ChatMessageContextMenu content={copySource} extraItems={rowActions}>
        <m.div
          data-message-id={message._id}
          initial={animateIn ? { opacity: 0, y: 10 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={tokenTransition.fast}
          className={cn(linkHighlight && "rounded-md t-anchor-flash")}
        >
          <QuietCommentCard
            message={{ ...message, reviewComment }}
            senderName={senderFirstName}
            repo={repo}
            onReply={onReply}
            threadControl={threadControl}
          />
        </m.div>
      </ChatMessageContextMenu>
    );
  }

  return (
    <>
      <ChatMessageContextMenu
        content={copySource}
        extraItems={rowActions}
        rating={rating}
        meta={
          streaming ? undefined : (
            <MessageMetaLine
              message={message}
              model={message.role === "assistant" ? turnModel : undefined}
              reasoningLevel={turnReasoningLevel}
              credentialSourceLabel={turnCredentialSourceLabel}
            />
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
              systemLines={systemLines}
              belowContent={belowContent}
              artifacts={artifacts}
            />
          ) : (
            <AIMessage
              from={message.role}
              className={
                isOtherUser ? "ml-0 mr-auto justify-start gap-1.5" : undefined
              }
            >
              {message.role === "user" ? (
                <UserTurn
                  message={message}
                  repo={repo}
                  isOtherUser={isOtherUser}
                  senderFirstName={senderFirstName}
                  joinsNext={joinsNext}
                  isHandoffBoundary={isHandoffBoundary}
                  belowContent={belowContent}
                  artifacts={artifacts}
                  bubble={bubbleChat}
                />
              ) : (
                <AssistantTurn
                  message={message}
                  turnState={turnState}
                  showScopeCheck={showScopeCheck}
                  bubble={bubbleChat}
                  joinsPrevious={joinsPrevious}
                  turnModel={turnModel}
                  streamingActivity={streamingActivity}
                  streamingContent={streamingContent}
                  onOpenFile={onOpenFile}
                  onViewDiff={onViewDiff}
                  onOpenAgentsTab={onOpenAgentsTab}
                  backgroundAgents={backgroundAgents}
                  sandboxRunning={sandboxRunning}
                  onRetryTurn={onRetryTurn}
                  precedingUser={precedingUser}
                  belowContent={belowContent}
                  artifacts={artifacts}
                />
              )}
            </AIMessage>
          )}
          {threadControl ? (
            <div
              className={cn(
                "mt-1 flex flex-wrap items-center gap-2",
                systemSent
                  ? "justify-center"
                  : message.role === "user" && !isOtherUser
                    ? "justify-end"
                    : cn(
                        "justify-start",
                        (isOtherUser || bubbleChat) && "pl-6",
                      ),
              )}
            >
              {threadControl}
            </div>
          ) : null}
        </m.div>
      </ChatMessageContextMenu>
      {checkpoint.dialogs}
    </>
  );
});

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
  systemLines,
  belowContent,
  artifacts,
}: {
  message: ChatBodyMessage;
  systemLines?: SystemLineGroup<ChatBodyMessage>;
  belowContent?: ReactNode;
  artifacts?: ReactNode;
}) {
  return (
    <div className="flex w-full flex-col gap-2">
      {systemLines ? (
        <SystemLineGroupLine group={systemLines} />
      ) : (
        <SystemSentLine message={message} />
      )}
      <ForwardedTaskMedia messages={systemLines?.messages ?? [message]} />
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
  isHandoffBoundary: boolean;
  belowContent?: ReactNode;
  artifacts?: ReactNode;
  bubble: BubbleChat | undefined;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-0.5",
        isOtherUser ? "items-start" : "items-end",
      )}
    >
      {isOtherUser && senderFirstName ? (
        <span
          data-pii
          className={cn(
            "text-2xs font-medium text-muted-foreground",
            "pl-9",
          )}
        >
          {senderFirstName}
        </span>
      ) : null}
      <UserTurnBubble
        message={message}
        repo={repo}
        isOtherUser={isOtherUser}
        joinsNext={joinsNext}
        bubble={bubble}
      />
      {isHandoffBoundary && message.model !== undefined ? (
        <HandoffModelChip
          model={message.model}
          className={isOtherUser ? "ml-6" : undefined}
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
  repo,
  isOtherUser,
  joinsNext,
  bubble,
}: {
  message: ChatBodyMessage;
  repo?: ChatRepo;
  isOtherUser: boolean;
  joinsNext: boolean;
  bubble: BubbleChat | undefined;
}) {
  const content = (
    <div className="flex min-w-0 max-w-full items-end gap-2">
      {isOtherUser ? (
        <div className="size-4 shrink-0">
          {joinsNext ? null : <UserMessageAvatar userId={message.userId} />}
        </div>
      ) : null}
      <MessageContent
        className={cn(
          "group px-3 py-2 text-foreground group-[.is-user]:text-foreground",
          isOtherUser
            ? "bg-secondary group-[.is-user]:ml-0 group-[.is-user]:bg-secondary"
            : "rounded-surface bg-primary/10 group-[.is-user]:bg-primary/10",
        )}
        style={
          isOtherUser ? { borderRadius: sideBubbleRadius(joinsNext) } : undefined
        }
      >
        <UserMessageBody message={message} repo={repo} />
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
  turnModel?: string;
  streamingActivity?: string;
  streamingContent?: string;
  onOpenFile?: (path: string) => void;
  onViewDiff?: (repoRelativePath?: string) => void;
  onOpenAgentsTab?: () => void;
  backgroundAgents?: ReadonlyArray<BackgroundAgentEntry>;
  sandboxRunning?: boolean;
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
  turnModel,
  streamingActivity,
  streamingContent,
  onOpenFile,
  onViewDiff,
  onOpenAgentsTab,
  backgroundAgents,
  sandboxRunning,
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
  const panelTabs =
    belowContent !== undefined &&
    turnErrorTitle === null &&
    message.content.trim().length > 0;

  return (
    <>
      <AssistantTurnContent
        bubble={bubble}
        joinsPrevious={joinsPrevious}
        message={message}
        turnState={turnState}
        streamingActivity={streamingActivity}
        streamingContent={streamingContent}
        onOpenFile={onOpenFile}
        onOpenAgentsTab={onOpenAgentsTab}
        backgroundAgents={backgroundAgents}
        sandboxRunning={sandboxRunning}
        onRetryTurn={onRetryTurn}
        precedingUser={precedingUser}
        belowContent={belowContent}
        turnErrorTitle={turnErrorTitle}
        panelTabs={panelTabs}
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
      {belowContent && !panelTabs ? (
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
  onOpenAgentsTab,
  backgroundAgents,
  sandboxRunning,
  onRetryTurn,
  precedingUser,
  belowContent,
  turnErrorTitle,
  panelTabs,
  bubble,
  joinsPrevious,
}: Omit<
  AssistantTurnProps,
  "showScopeCheck" | "turnModel" | "artifacts"
> & {
  turnErrorTitle: string | null;
  panelTabs: boolean;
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

  const agentSpawn = !onOpenAgentsTab
    ? null
    : deriveAgentSpawnSummary({
        activityLog: message.activityLog,
        streamingActivity,
        backgroundAgents,
        sandboxRunning,
      });
  const agentSpawnRow =
    agentSpawn && onOpenAgentsTab ? (
      <AgentSpawnCtaRow summary={agentSpawn} onOpen={onOpenAgentsTab} />
    ) : null;

  const content = (
    <MessageContent
      className={
        bubble === "ave"
          ? "rounded-surface bg-surface-secondary py-2 group-[.is-assistant]:px-3"
          : "px-1 py-2"
      }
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
          {agentSpawnRow}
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
          {agentSpawnRow}
          {bubble || simpleChatActivity ? (
            <AssistantQuestionCards steps={questionSteps} />
          ) : null}
          <AssistantTurnOutcome
            message={message}
            turnErrorTitle={turnErrorTitle}
            panelTabs={panelTabs}
            belowContent={belowContent}
            onRetryTurn={onRetryTurn}
            precedingUser={precedingUser}
          />
          <AgentMedia entries={mediaEntries} />
        </>
      )}
    </MessageContent>
  );

  return bubble ? (
    <div className="w-full min-w-0">
      {bubble === "coordinator" && !joinsPrevious ? (
        <EvaSenderRow />
      ) : null}
      <div
        className={cn(
          "min-w-0",
          bubble === "ave" ? "w-fit max-w-full" : "max-w-full",
        )}
      >
        {content}
      </div>
    </div>
  ) : (
    content
  );
}

function AssistantTurnOutcome({
  message,
  turnErrorTitle,
  panelTabs,
  belowContent,
  onRetryTurn,
  precedingUser,
}: {
  message: ChatBodyMessage;
  turnErrorTitle: string | null;
  panelTabs: boolean;
  belowContent?: ReactNode;
  onRetryTurn?: ChatMessageProps["onRetryTurn"];
  precedingUser?: ChatMessageProps["precedingUser"];
}) {
  const turnProse = (
    <Markdown mode="static" components={CHAT_MARKDOWN_COMPONENTS}>
      {message.content}
    </Markdown>
  );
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
          {panelTabs ? (
            <ChatUiPanelTabs panel={belowContent} text={turnProse} />
          ) : (
            turnProse
          )}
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
        <CollapsibleUserMessageBody text={message.content}>
          <ReviewCommentMessage text={message.content} repo={repo} />
        </CollapsibleUserMessageBody>
      ) : null}
    </>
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
