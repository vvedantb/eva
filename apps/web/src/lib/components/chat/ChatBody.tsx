import { useChatTiming } from "@/lib/hooks/usePerformance";
import {
  useMessagingChat,
  useSimpleViewPart,
} from "@eva/shared/experimentalFlags";
import {
  cn,
  ChatDayDivider,
  ChatJumpRail,
  Conversation,
  ConversationContent,
  ConversationScrollButton,
  buildChatJumpRailTicks,
  tokenTransition,
} from "@vvedantb/ui";
import { findNewMessageIds, useChatRecap } from "@eva/shared/chatReadState";
import { GenerativeUiPanel } from "@vvedantb/ui/generative-ui";
import {
  ChatEmptyState,
  ChatTranscriptLoading,
} from "@/lib/components/chat/_components/ChatTranscriptStates";
import { AnimatePresence, m } from "motion/react";
import { ChatNewDivider } from "@/lib/components/chat/_components/ChatNewDivider";
import { ChatRecapCard } from "@/lib/components/chat/_components/ChatRecapCard";
import { ChatNewMessagesPill } from "@/lib/components/chat/_components/ChatNewMessagesPill";
import { ChatBottomPin } from "@/lib/components/chat/_components/ChatBottomPin";
import {
  ChatEarlierTurnsLoader,
  type TranscriptScrollAnchor,
} from "@/lib/components/chat/_components/ChatEarlierTurnsLoader";
import { useSeenOnce } from "@/lib/components/chat/useSeenOnce";
import {
  ChatComposer,
  type ChatModelPicker,
  type LocalChatDraft,
} from "@/lib/components/chat/ChatComposer";
import { ChatMessage } from "@/lib/components/chat/ChatMessage";
import { SystemAlertMessage } from "@/lib/components/SystemAlertMessage";
import { TaskEventLines } from "@/lib/components/chat/TaskEventLines";
import { placeTaskEvents, useTaskEvents } from "@eva/shared/taskEvents";
import { AssistantCiteToolbar } from "@/lib/components/chat/AssistantCiteToolbar";
import { PendingSnapshotChips } from "@/lib/components/chat/PendingSnapshotChips";
import { PendingWebMcpChips } from "@/lib/components/chat/PendingWebMcpChips";
import { PendingPullRequestChips } from "@/lib/components/chat/PendingPullRequestChips";
import { appendPullRequestsToPrompt } from "@/lib/components/chat/pullRequestContext";
import { ThreadFindBar } from "@/lib/components/chat/ThreadFindBar";
import {
  collectThreadFindDocuments,
  findThreadMatches,
} from "@/lib/components/chat/threadFind";
import { MessageForkDialog } from "@/lib/components/chat/MessageForkDialog";
import {
  BUBBLE_CHAT_NAME,
  findUpdateFolds,
  foldDividerRow,
  canForkMessage,
  collectForkPrefix,
  forkThreadTitle,
  formatForkPrompt,
  hasInlineRetry,
  placeChatUiPanels,
  SANDBOX_CHAT_COPY,
  findChatSwitchLines,
  type ChatSwitchLine,
} from "@eva/shared";
import { tokenizedToDisplayText } from "@/lib/components/mentions";
import {
  appendCitationsToPrompt,
  canQuoteMessage,
  citeMessage,
} from "@eva/shared/assistantCitation";
import { requestComposerFocus } from "@/lib/components/chat/composerFocusRequest";
import { appendSnapshotsToPrompt } from "@/lib/components/sandbox/previewSnapshot";
import { appendWebMcpToPrompt } from "@/lib/components/sandbox/previewWebMcp";
import {
  PendingCitationsProvider,
  usePendingCitations,
} from "@/lib/contexts/PendingCitationsContext";
import { usePendingPreviewSnapshots } from "@/lib/contexts/PendingPreviewSnapshotsContext";
import { usePendingWebMcp } from "@/lib/contexts/PendingWebMcpContext";
import {
  PendingPullRequestsProvider,
  usePendingPullRequests,
} from "@/lib/contexts/PendingPullRequestsContext";
import { OpenQuestionShownElsewhereContext } from "@/lib/components/chat/_components/AssistantQuestionCards";
import {
  ChatInlineQuestion,
  ChatQuestionDock,
} from "@/lib/components/chat/ChatQuestionDock";
import { useAgentReplyChime } from "@/lib/components/chat/useAgentReplyChime";
import { useChatReadState } from "@/lib/components/chat/useChatReadState";
import { ChatHtmlFrame } from "@/lib/components/chat/generativeHtml/ChatHtmlFrame";
import { EnvVarRequestCard } from "@/lib/components/chat/_components/EnvVarRequestCard";
import { SessionProposalCard } from "@/lib/components/chat/_components/SessionProposalCard";
import { ChatArtifactCard } from "@/lib/components/artifacts/ChatArtifactCard";
import { ChatDocumentLinkProvider } from "@/lib/components/chat/ChatDocumentLinkContext";
import { ChatDocCard } from "@/lib/components/docs/ChatDocCard";
import { AgentFeedbackCard } from "@/lib/components/chat/feedback/AgentFeedbackCard";
import { groupChatFeedback } from "@eva/shared/chatFeedback";
import { startTransition, useDeferredValue, useRef, useState } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useHeldQuery } from "@/lib/hooks/useHeldQuery";
import { useChatTeammates } from "@/lib/hooks/useChatTeammates";
import type { TranscriptReach } from "@/lib/hooks/useChatTranscript";
import { api, type Doc, type Id } from "@eva/backend";
import type { ChatDraftSeed } from "@/lib/components/chat/useChatDraftSeed";
import {
  buildMessageHistory,
  buildPrecedingUserTurns,
  type BubbleChat,
  type ChatParentId,
  findLastUserMessageIndex,
  findBubbleGroups,
  findStreamingTargetMessage,
  findTurnWindowStart,
  isOtherUserChatMessage,
  TRANSCRIPT_TURN_WINDOW,
  visibleChatMessages,
  type ChatBodyMessage,
  type ChatBodyQueuedMessage,
  type ChatHeldFollowUp,
  type ChatRepo,
} from "@/lib/components/chat/chatBodyUtils";
import { findDayBoundaryIds } from "@eva/shared/dayLabel";
import {
  chatTypers,
  chatTypingRoom,
  liveTurnShowsTypingBubble,
} from "@eva/shared/typingPresence";
import { TypingBubble } from "@/lib/components/chat/TypingIndicator";
import {
  findMidTurnSends,
  sendsDuring,
  useWorkingLabel,
} from "@eva/shared/messagingChat";
import { NotesAbove } from "@/lib/components/chat/_components/TurnNotes";
import { useTypingPresence } from "@/lib/hooks/useTypingPresence";
import {
  findQuestionAnchorId,
  parsePendingQuestion,
} from "@eva/shared/pendingQuestion";

import { useLinkedMessageId } from "@/lib/components/chat/messageLink";
import { ChatMessageScroll } from "@/lib/components/chat/ChatMessageScroll";

export interface ChatSendOptions {
  draftContent?: string;
}

interface TranscriptWindow {
  key: string;
  firstId: string | undefined;
  anchor?: TranscriptScrollAnchor;
  scrollTo?: { messageId: string };
}

const FIND_SEARCH_DELAY_MS = 350;

interface InlineCard {
  _id: string;
  messageId?: string;
  createdAt: number;
  card:
    | { kind: "panel"; spec: string }
    | { kind: "html"; render: Doc<"chatHtmlRenders"> }
    | { kind: "envVarRequest"; request: Doc<"envVarRequests"> }
    | { kind: "sessionProposal"; proposal: Doc<"sessionProposals"> };
}

export interface ChatBodyProps {
  repo?: ChatRepo;
  conversationId: string;
  chatParentId?: ChatParentId;
  isRouteActive?: boolean;
  messages: ChatBodyMessage[];
  isLoadingMessages?: boolean;
  hasOlderHistory: boolean | undefined;
  historyBefore?: number;
  onLoadOlderHistory?: () => void;
  onReachHistory?: (target: TranscriptReach) => void;
  isReachingHistory?: boolean;
  queuedMessages: ChatBodyQueuedMessage[];
  queueLabel?: string;
  heldFollowUps?: ChatHeldFollowUp[];
  streamingActivity?: string;
  streamingContent?: string;
  streamingPendingQuestion?: string;
  blockingQuestion?: { toolUseId: string; payload: string };
  onAnswerBlockingQuestion?: (
    toolUseId: string,
    answers: Record<string, string>,
  ) => Promise<void>;
  pinnedQuestion?: { payload: string; askedAt: number };
  onClosePinnedQuestion?: (askedAt: number) => Promise<void>;
  isExecuting: boolean;
  isInputDisabled: boolean;
  isArchived?: boolean;
  archivedBar?: React.ReactNode;
  placeholder: string;
  emptyStateTitle: string;
  emptyStateDescription?: string;
  emptyState?: React.ReactNode;
  disabledReason?: string;
  onStartSandbox?: () => void;
  modelPicker?: ChatModelPicker;
  onSend: (
    content: string,
    attachmentStorageIds?: Id<"_storage">[],
    options?: ChatSendOptions,
  ) => Promise<void>;
  onCancel: () => Promise<void>;
  preInputContent?: React.ReactNode;
  composerChips?: React.ReactNode;
  transcriptTail?: React.ReactNode;
  usageMeter?: React.ReactNode;
  underCardLeading?: React.ReactNode;
  draft?: ChatDraftSeed;
  localDraft?: LocalChatDraft;
  isDraftLoading?: boolean;
  onOpenFile?: (path: string) => void;
  hasPendingContext?: boolean;
  onOpenDocument?: (docId: string) => void;
  allowEmptySubmit?: boolean;
  onForkTranscript?: (input: {
    throughMessageId: string;
    title: string;
    prompt: string;
  }) => Promise<void>;
  hideJumpRail?: boolean;
  bubbleChat?: BubbleChat;
  sendsInstantly?: boolean;
  canStop?: boolean;
  onOpenThread?: (messageId: string) => void;
  asksChatId?: Id<"sessionChats">;
}

export function ChatBody(props: ChatBodyProps) {
  return (
    <PendingCitationsProvider>
      <PendingPullRequestsProvider>
        <ChatDocumentLinkProvider
          value={
            props.onOpenDocument
              ? { openDocument: props.onOpenDocument }
              : null
          }
        >
          <ChatBodyInner {...props} />
        </ChatDocumentLinkProvider>
      </PendingPullRequestsProvider>
    </PendingCitationsProvider>
  );
}

function ChatBodyInner({
  repo,
  conversationId,
  chatParentId,
  isRouteActive = true,
  messages,
  isLoadingMessages = false,
  hasOlderHistory,
  historyBefore,
  onLoadOlderHistory,
  onReachHistory,
  isReachingHistory = false,
  queuedMessages,
  queueLabel,
  heldFollowUps,
  streamingActivity,
  streamingContent,
  streamingPendingQuestion,
  blockingQuestion,
  onAnswerBlockingQuestion,
  pinnedQuestion,
  onClosePinnedQuestion,
  isExecuting,
  isInputDisabled,
  isArchived,
  archivedBar,
  placeholder,
  emptyStateTitle,
  emptyStateDescription = "",
  emptyState,
  disabledReason = SANDBOX_CHAT_COPY.asleepDisabledReason,
  onStartSandbox,
  modelPicker,
  onSend,
  onCancel,
  preInputContent,
  composerChips,
  transcriptTail,
  usageMeter,
  underCardLeading,
  draft,
  localDraft,
  isDraftLoading,
  onOpenFile,
  hasPendingContext,
  onOpenDocument,
  allowEmptySubmit,
  onForkTranscript,
  hideJumpRail = false,
  bubbleChat,
  sendsInstantly = false,
  canStop = true,
  onOpenThread,
  asksChatId,
}: ChatBodyProps) {
  const citations = usePendingCitations();
  const snapshots = usePendingPreviewSnapshots();
  const webmcp = usePendingWebMcp();
  const pullRequests = usePendingPullRequests();
  const sendWithPendingContext = async (
    content: string,
    attachmentStorageIds?: Id<"_storage">[],
  ) => {
    const sentCitations = citations?.items ?? [];
    const sentSnapshots = snapshots?.items ?? [];
    const sentWebMcp = webmcp?.items ?? [];
    const sentPullRequests = pullRequests?.items ?? [];
    const withCitations = appendCitationsToPrompt(content, sentCitations);
    const withPullRequests = appendPullRequestsToPrompt(
      withCitations,
      sentPullRequests,
    );
    const withSnapshots = appendSnapshotsToPrompt(
      withPullRequests,
      sentSnapshots.map((item) => item.snapshot),
    );
    const withWebMcp = appendWebMcpToPrompt(
      withSnapshots,
      sentWebMcp.map((item) => item.discovery),
    );
    timing.sent();
    void onSend(withWebMcp, attachmentStorageIds, {
      draftContent: content,
    }).then(
      () => {
        for (const citation of sentCitations) citations?.remove(citation.id);
        for (const item of sentSnapshots) snapshots?.remove(item.id);
        for (const item of sentWebMcp) webmcp?.remove(item.id);
        for (const pr of sentPullRequests) pullRequests?.remove(pr.url);
      },
      timing.failed,
    );
  };
  const hasComposerContext =
    (hasPendingContext ?? false) ||
    (citations?.items.length ?? 0) > 0 ||
    (snapshots?.items.length ?? 0) > 0 ||
    (webmcp?.items.length ?? 0) > 0 ||
    (pullRequests?.items.length ?? 0) > 0;
  const simpleChatActivity = useSimpleViewPart("chatActivity");
  const displayMessages = visibleChatMessages(messages, simpleChatActivity);
  const experimentalFlags = useQuery(api.auth.getExperimentalFlags);
  const showJumpRail =
    !hideJumpRail && experimentalFlags?.hideChatJumpRail !== true;

  const lastMessageId = messages.at(-1)?._id;
  const predictionTarget =
    chatParentId && isRouteActive && !isExecuting && lastMessageId
      ? { parentId: chatParentId, lastMessageId }
      : undefined;

  const userMessages = useHeldQuery(
    api.messages.listUserMessagesByParent,
    chatParentId && isRouteActive && showJumpRail && hasOlderHistory && historyBefore !== undefined
      ? { parentId: chatParentId, before: historyBefore }
      : "skip",
  );
  const firstLoadedAt = messages[0]?._creationTime;
  const unloadedUserMessages =
    hasOlderHistory && userMessages && firstLoadedAt !== undefined
      ? userMessages
          .filter((message) => message._creationTime < firstLoadedAt)
          .map(
            (
              message,
            ): Pick<
              ChatBodyMessage,
              "_id" | "role" | "content" | "isSystemAlert"
            > => ({ ...message, role: "user" }),
          )
      : [];
  const jumpRailTicks = buildChatJumpRailTicks(
    [...unloadedUserMessages, ...displayMessages].map((message) => ({
      id: message._id,
      role: message.role,
      content: message.content,
      isSystemAlert: message.isSystemAlert,
    })),
  );

  const deferredStreamingActivity = useDeferredValue(streamingActivity);

  const lastMessage = displayMessages[displayMessages.length - 1];
  const streamingTarget = findStreamingTargetMessage(displayMessages);
  const streamingTargetId = streamingTarget?._id;
  const assistantBubbles = bubbleChat !== undefined;
  const messagingChat = useMessagingChat() && !assistantBubbles;
  const liveTurnId =
    streamingTarget !== undefined &&
    streamingTarget.role === "assistant" &&
    !streamingTarget.content &&
    streamingTarget.finishedAt === undefined
      ? streamingTarget._id
      : undefined;
  const typingBubbleTurnId =
    !messagingChat &&
    liveTurnShowsTypingBubble({
      bubbleChat: assistantBubbles,
      simpleActivity: simpleChatActivity,
      activity: deferredStreamingActivity,
      text: streamingContent,
    })
      ? liveTurnId
      : undefined;
  const midTurn = messagingChat ? findMidTurnSends(displayMessages) : null;
  const waitingSends = useHeldQuery(
    api.queuedMessages.listWaitingSends,
    messagingChat && chatParentId ? { parentId: chatParentId } : "skip",
  );
  const messageGap = assistantBubbles ? "gap-5" : "gap-3";

  const [dismissedQuestionKey, setDismissedQuestionKey] = useState<
    string | null
  >(null);
  const [isAnsweringQuestion, setIsAnsweringQuestion] = useState(false);
  const [forkThroughId, setForkThroughId] = useState<string | null>(null);
  const serverForkPrefix = useQuery(
    api.messages.forkPrefixByParent,
    forkThroughId !== null && hasOlderHistory && chatParentId
      ? { parentId: chatParentId, throughMessageId: forkThroughId }
      : "skip",
  );
  const pendingQuestionRaw =
    streamingPendingQuestion ??
    streamingTarget?.pendingQuestion ??
    lastMessage?.pendingQuestion;
  const questionDismissed =
    pendingQuestionRaw !== undefined &&
    pendingQuestionRaw !== null &&
    pendingQuestionRaw !== "" &&
    dismissedQuestionKey === pendingQuestionRaw;
  const activePendingQuestion = questionDismissed
    ? null
    : parsePendingQuestion(pendingQuestionRaw);
  const blockingQuestions = blockingQuestion
    ? parsePendingQuestion(blockingQuestion.payload)
    : null;
  const dockedQuestions = blockingQuestions ?? activePendingQuestion;
  const pinnedQuestions = pinnedQuestion
    ? parsePendingQuestion(pinnedQuestion.payload)
    : null;

  const handlePinnedAnswer = async (answer: string) => {
    if (!pinnedQuestion) return;
    const { askedAt } = pinnedQuestion;
    setIsAnsweringQuestion(true);
    try {
      await onSend(answer);
      if (onClosePinnedQuestion) await onClosePinnedQuestion(askedAt);
    } catch (error) {
      setIsAnsweringQuestion(false);
      throw error;
    }
    setIsAnsweringQuestion(false);
  };

  const handleQuestionAnswer = async (answer: string) => {
    if (pendingQuestionRaw) {
      setDismissedQuestionKey(pendingQuestionRaw);
    }
    setIsAnsweringQuestion(true);
    try {
      await onSend(answer);
    } catch (error) {
      setIsAnsweringQuestion(false);
      throw error;
    }
    setIsAnsweringQuestion(false);
  };

  const handleBlockingAnswer = async (answers: Record<string, string>) => {
    if (!blockingQuestion || !onAnswerBlockingQuestion) return;
    setIsAnsweringQuestion(true);
    try {
      await onAnswerBlockingQuestion(blockingQuestion.toolUseId, answers);
    } catch (error) {
      setIsAnsweringQuestion(false);
      throw error;
    }
    setIsAnsweringQuestion(false);
  };

  const messageHistory = buildMessageHistory([
    ...unloadedUserMessages,
    ...displayMessages,
  ]);

  const lastUserMessageIndex = findLastUserMessageIndex(displayMessages);

  const switchLines = simpleChatActivity
    ? new Map<string, ChatSwitchLine[]>()
    : findChatSwitchLines(displayMessages);
  const dayBoundaryIds = findDayBoundaryIds(displayMessages);
  const findDocuments = collectThreadFindDocuments(
    displayMessages.map((message) => ({
      id: message._id,
      text: tokenizedToDisplayText(
        message.content.trim().length > 0
          ? message.content
          : message._id === streamingTargetId
            ? (streamingContent ?? "")
            : "",
      ),
      skip: message.isSystemAlert === true,
    })),
  );

  const currentUserId = useQuery(api.auth.me);
  const typing = useTypingPresence(
    chatTypingRoom(conversationId),
    currentUserId ?? undefined,
  );
  const messagingTurnId =
    messagingChat && !dockedQuestions ? liveTurnId : undefined;
  const workingLabel = useWorkingLabel(
    messagingTurnId,
    deferredStreamingActivity,
  );
  const typingRow = (
    <TypingBubble
      status={workingLabel}
      typers={chatTypers(
        typing.typingUsers,
        (typingBubbleTurnId ?? messagingTurnId) === undefined
          ? null
          : bubbleChat
            ? BUBBLE_CHAT_NAME[bubbleChat]
            : BUBBLE_CHAT_NAME.coordinator,
      )}
    />
  );

  const lastUserMessage = displayMessages[lastUserMessageIndex];
  useAgentReplyChime({
    conversationId,
    isExecuting,
    isOwnTurn:
      lastUserMessage === undefined ||
      !isOtherUserChatMessage(lastUserMessage, currentUserId),
  });
  const { newSinceAt } = useChatReadState({
    parentId: chatParentId,
    active: isRouteActive,
  });
  const newMessageIds = findNewMessageIds(
    displayMessages,
    newSinceAt,
    currentUserId,
  );
  const newBoundaryId = newMessageIds[0];
  const dividerIds =
    newBoundaryId === undefined
      ? dayBoundaryIds
      : new Set([...dayBoundaryIds, newBoundaryId]);
  const updateFolds = findUpdateFolds(displayMessages);
  const taskEventRows = useTaskEvents(chatParentId);
  const shownRows = displayMessages.filter(
    (message) =>
      !updateFolds.hidden.has(message._id) &&
      message._id !== typingBubbleTurnId,
  );
  const taskEvents = placeTaskEvents(
    shownRows,
    taskEventRows ?? [],
    hasOlderHistory,
  );
  const bubbleGroups = findBubbleGroups(displayMessages, {
    currentUserId: currentUserId ?? undefined,
    assistantBubbles,
    breaksBefore: new Set([
      ...dividerIds,
      ...taskEvents.breaksBefore,
      ...switchLines.keys(),
    ]),
  });
  const { recap, dismiss: dismissRecap, rate: rateRecap } = useChatRecap({
    parentId: chatParentId,
    active: isRouteActive,
    messages: displayMessages,
    currentUserId,
  });
  const recapCard =
    recap && repo && displayMessages.length > 0 ? (
      <ChatRecapCard
        kind={recap.kind}
        since={recap.since}
        text={recap.text}
        rating={recap.rating}
        onRate={rateRecap}
        repo={repo}
        onDismiss={dismissRecap}
      />
    ) : null;
  const newDivider = useSeenOnce(newBoundaryId);

  const windowKey = chatParentId ?? conversationId;
  const [transcriptWindow, setTranscriptWindow] = useState<TranscriptWindow>({
    key: windowKey,
    firstId: undefined,
  });
  const ownWindow =
    transcriptWindow.key === windowKey ? transcriptWindow : undefined;
  const pinnedIndex =
    ownWindow?.firstId === undefined
      ? -1
      : displayMessages.findIndex(
          (message) => message._id === ownWindow.firstId,
        );
  const newBoundaryIndex =
    newBoundaryId === undefined
      ? -1
      : displayMessages.findIndex((message) => message._id === newBoundaryId);
  const baseWindowStart =
    pinnedIndex >= 0
      ? pinnedIndex
      : findTurnWindowStart(displayMessages, TRANSCRIPT_TURN_WINDOW);
  const linkedParam = useLinkedMessageId();
  const linkedIndex =
    linkedParam === null || !isRouteActive
      ? -1
      : displayMessages.findIndex((message) => message._id === linkedParam);
  const linkedMessageId =
    linkedIndex >= 0 ? displayMessages[linkedIndex]?._id : undefined;
  const windowStart = Math.min(
    baseWindowStart,
    ...[
      newBoundaryIndex,
      linkedIndex >= 0
        ? findTurnWindowStart(displayMessages, 1, linkedIndex + 1)
        : -1,
    ].filter((index) => index >= 0),
  );
  const windowFirstId = displayMessages[windowStart]?._id;
  if (windowFirstId !== undefined && ownWindow?.firstId !== windowFirstId) {
    setTranscriptWindow({
      ...ownWindow,
      key: windowKey,
      firstId: windowFirstId,
    });
  }

  const extendWindowTo = (
    index: number,
    extra: Pick<TranscriptWindow, "anchor" | "scrollTo">,
  ) => {
    const firstId = displayMessages[index]?._id;
    if (firstId === undefined || index >= windowStart) return;
    setTranscriptWindow({ key: windowKey, firstId, ...extra });
  };

  const loadEarlierTurns = (anchor: TranscriptScrollAnchor | undefined) => {
    startTransition(() => {
      extendWindowTo(
        findTurnWindowStart(
          displayMessages,
          TRANSCRIPT_TURN_WINDOW,
          windowStart,
        ),
        { anchor },
      );
    });
  };

  const [pendingJump, setPendingJump] = useState<
    { kind: "message"; messageId: string } | { kind: "find"; query: string }
  >();

  const revealMessage = (messageId: string) => {
    const index = displayMessages.findIndex(
      (message) => message._id === messageId,
    );
    if (index < 0) {
      if (!hasOlderHistory || !onReachHistory) return;
      setPendingJump({ kind: "message", messageId });
      onReachHistory({ messageId });
      return;
    }
    startTransition(() => {
      extendWindowTo(index, { scrollTo: { messageId } });
    });
  };

  const firstFindMatchStart = (query: string) => {
    const first = findThreadMatches(findDocuments, query)[0];
    if (!first) return -1;
    const index = displayMessages.findIndex(
      (message) => message._id === first.messageId,
    );
    return index < 0 ? -1 : findTurnWindowStart(displayMessages, 1, index + 1);
  };

  const findSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [findJumpKey, setFindJumpKey] = useState(0);

  const revealFirstFindMatch = (query: string) => {
    extendWindowTo(firstFindMatchStart(query), {});
    if (findSearchTimer.current !== null) clearTimeout(findSearchTimer.current);
    findSearchTimer.current = null;
    if (!hasOlderHistory || !onReachHistory || query.trim().length === 0) {
      return;
    }
    findSearchTimer.current = setTimeout(() => {
      findSearchTimer.current = null;
      setPendingJump({ kind: "find", query });
      onReachHistory({ search: query });
    }, FIND_SEARCH_DELAY_MS);
  };

  if (pendingJump?.kind === "message") {
    const index = displayMessages.findIndex(
      (message) => message._id === pendingJump.messageId,
    );
    if (index >= 0) {
      setPendingJump(undefined);
      extendWindowTo(index, { scrollTo: { messageId: pendingJump.messageId } });
    } else if (!isReachingHistory) {
      setPendingJump(undefined);
    }
  } else if (pendingJump?.kind === "find" && !isReachingHistory) {
    setPendingJump(undefined);
    extendWindowTo(firstFindMatchStart(pendingJump.query), {});
    setFindJumpKey(findJumpKey + 1);
  }

  const jumpToNewDivider = () => {
    newDivider.element?.scrollIntoView({ behavior: "smooth", block: "center" });
    newDivider.markSeen();
  };

  const chatUiPanels = useHeldQuery(
    api.chatUi.listByParent,
    chatParentId ? { parentId: chatParentId } : "skip",
  );
  const htmlRenders = useHeldQuery(
    api.chatHtml.listByParent,
    chatParentId ? { parentId: chatParentId } : "skip",
  );
  const envVarRequests = useHeldQuery(
    api.envVarRequests.listByParent,
    chatParentId ? { parentId: chatParentId } : "skip",
  );
  const sessionProposals = useHeldQuery(
    api.sessionProposals.listByParent,
    chatParentId ? { parentId: chatParentId } : "skip",
  );
  const panelPlacement = placeChatUiPanels(
    [
      ...(chatUiPanels ?? []).map(
        (panel): InlineCard => ({
          _id: panel._id,
          messageId: panel.messageId,
          createdAt: panel.createdAt,
          card: { kind: "panel", spec: panel.spec },
        }),
      ),
      ...(htmlRenders ?? []).map(
        (render): InlineCard => ({
          _id: render._id,
          messageId: render.messageId,
          createdAt: render.createdAt,
          card: { kind: "html", render },
        }),
      ),
      ...(envVarRequests ?? []).map(
        (request): InlineCard => ({
          _id: request._id,
          messageId: request.messageId,
          createdAt: request.createdAt,
          card: { kind: "envVarRequest", request },
        }),
      ),
      ...(sessionProposals ?? []).map(
        (proposal): InlineCard => ({
          _id: proposal._id,
          messageId: proposal.messageId,
          createdAt: proposal.createdAt,
          card: { kind: "sessionProposal", proposal },
        }),
      ),
    ],
    displayMessages,
    hasOlderHistory,
  );

  const chatArtifacts = useHeldQuery(
    api.artifacts.listForChat,
    chatParentId ? { parentId: chatParentId } : "skip",
  );
  const chatDocs = useHeldQuery(
    api.docs.listForChat,
    chatParentId ? { parentId: chatParentId } : "skip",
  );
  const chatFeedback = useHeldQuery(
    api.feedback.listForChat,
    chatParentId ? { parentId: chatParentId } : "skip",
  );
  const feedback = groupChatFeedback(chatFeedback ?? [], currentUserId);
  const turnOutputPlacement = placeChatUiPanels(
    [
      ...(chatArtifacts ?? []).map((artifact) => ({
        _id: artifact._id,
        messageId: artifact.messageId,
        createdAt: artifact.createdAt,
        node: <ChatArtifactCard key={artifact._id} artifact={artifact} />,
      })),
      ...(chatDocs ?? []).map((doc) => ({
        _id: doc._id,
        messageId: doc.messageId,
        createdAt: doc.createdAt,
        node: (
          <ChatDocCard
            key={doc._id}
            doc={doc}
            basePath={repo?.basePath}
            onOpenDocument={onOpenDocument}
          />
        ),
      })),
      ...feedback.agentReports.map((report) => ({
        _id: report._id,
        messageId: report.messageId,
        createdAt: report.createdAt,
        node: <AgentFeedbackCard key={report._id} feedback={report} />,
      })),
    ],
    displayMessages,
    hasOlderHistory,
  );
  const renderTurnOutput = (messageId: string) => {
    const outputs = turnOutputPlacement.byMessageId.get(messageId);
    return outputs ? outputs.map((output) => output.node) : undefined;
  };

  const teammates = useChatTeammates(displayMessages, currentUserId, windowKey);
  const chatDataLoading =
    chatParentId !== undefined &&
    [
      chatUiPanels,
      htmlRenders,
      envVarRequests,
      sessionProposals,
      chatArtifacts,
      chatDocs,
      chatFeedback,
    ].includes(undefined) ||
    teammates.loading;
  const transcriptShown = displayMessages.length > 0 && !chatDataLoading;
  const backlogReady = useDeferredValue(transcriptShown, false);
  const showTranscript =
    transcriptShown && (backlogReady || lastUserMessageIndex <= windowStart);
  const timing = useChatTiming(
    chatParentId, showTranscript || (!isLoadingMessages && !chatDataLoading && !messages.length),
    displayMessages[lastUserMessageIndex]?._id, streamingTargetId, streamingContent, streamingActivity,
  );
  const rowsAnimateIn = useDeferredValue(
    !isLoadingMessages && !chatDataLoading,
    false,
  );

  const renderedFrom =
    lastUserMessageIndex < 0
      ? 0
      : backlogReady
        ? windowStart
        : lastUserMessageIndex;
  const renderedIds = new Set(
    displayMessages.slice(renderedFrom).map((message) => message._id),
  );
  const questionAnchorId = pinnedQuestion
    ? findQuestionAnchorId(
        shownRows.filter((row) => renderedIds.has(row._id)),
        pinnedQuestion.askedAt,
      )
    : undefined;
  const openQuestionRowId =
    pinnedQuestions || dockedQuestions
      ? (questionAnchorId ??
        shownRows.findLast((row) => row.role === "assistant")?._id)
      : undefined;
  const inlineQuestion =
    pinnedQuestions && !isArchived ? (
      <ChatInlineQuestion
        key={pinnedQuestion?.askedAt}
        questions={pinnedQuestions}
        onAnswer={handlePinnedAnswer}
        isLoading={isAnsweringQuestion}
      />
    ) : null;

  const handleRetryTurn =
    isArchived || isExecuting
      ? undefined
      : (content: string, attachmentStorageIds?: Id<"_storage">[]) => {
          void onSend(content, attachmentStorageIds).catch(() => {});
        };

  const handlePanelReply =
    isArchived || isInputDisabled
      ? undefined
      : (message: string) => {
          void onSend(message).catch(() => {});
        };

  const renderChatUiPanels = (panels: typeof panelPlacement.trailing) =>
    panels.length === 0
      ? undefined
      : panels.map(({ _id, card }) => {
          switch (card.kind) {
            case "panel":
              return (
                <GenerativeUiPanel
                  key={_id}
                  spec={card.spec}
                  onReply={handlePanelReply}
                  data-testid="chat-ui-panel"
                />
              );
            case "html":
              return <ChatHtmlFrame key={_id} render={card.render} />;
            case "envVarRequest":
              return (
                <EnvVarRequestCard
                  key={_id}
                  request={card.request}
                  onReply={handlePanelReply}
                />
              );
            case "sessionProposal":
              return (
                <SessionProposalCard
                  key={_id}
                  proposal={card.proposal}
                  basePath={repo?.basePath}
                  onReply={handlePanelReply}
                />
              );
          }
        });

  const precedingUserTurns = buildPrecedingUserTurns(displayMessages);

  const quoteReply = (message: ChatBodyMessage) => {
    const citation = citeMessage(message, {
      currentUserId,
      teammates: teammates.byId,
    });
    if (!citation) return;
    citations?.add(citation);
    requestComposerFocus();
  };
  const showMessage = (messageId: string) => {
    revealMessage(messageId);
    citations?.reveal(messageId);
  };
  const composerShown = !isArchived && !dockedQuestions;

  const renderMessage = (message: ChatBodyMessage, isBacklog = false) => {
    if (message._id === typingBubbleTurnId) return null;
    if (updateFolds.hidden.has(message._id)) return null;
    const updateFold = updateFolds.byLastId.get(message._id);
    const foldRows = updateFold ?? [message];
    const dayRow = foldDividerRow(foldRows, dayBoundaryIds);
    const startsNew = foldRows.some((row) => row._id === newBoundaryId);
    const isStreamingTarget = message._id === streamingTargetId;
    const isOtherUser = isOtherUserChatMessage(message, currentUserId);
    const joinsPrevious = bubbleGroups.joinsPrevious.has(message._id);
    const joinsNext = bubbleGroups.joinsNext.has(message._id);
    const senderFirstName =
      isOtherUser && message.userId && !joinsPrevious
        ? teammates.firstNames.get(message.userId)
        : undefined;
    const precedingUser = precedingUserTurns.get(message._id);
    const messageSwitchLines = switchLines.get(message._id) ?? [];
    const leadingEvents =
      message._id === shownRows[0]?._id ? taskEvents.leading : [];
    const replyBeingWritten = midTurn?.replyOf.get(message._id);

    return (
      <div
        key={message._id}
        className={cn(
          "flex flex-col gap-3",
          joinsPrevious && (assistantBubbles ? "-mt-4" : "-mt-2"),
        )}
      >
        {dayRow ? <ChatDayDivider timestamp={dayRow.timestamp} /> : null}
        {startsNew ? (
          <ChatNewDivider ref={newDivider.ref} />
        ) : null}
        <TaskEventLines events={leadingEvents} />
        {messageSwitchLines.map((line) => (
          <SystemAlertMessage
            key={line.text}
            content={line.text}
            pii={line.pii}
            timestamp={message.timestamp}
          />
        ))}
        {midTurn && replyBeingWritten ? (
          <NotesAbove
            messageId={message._id}
            activity={
              replyBeingWritten._id === streamingTargetId
                ? deferredStreamingActivity
                : replyBeingWritten.activityLog
            }
            sends={sendsDuring(midTurn, replyBeingWritten._id)}
          />
        ) : null}
        <OpenQuestionShownElsewhereContext
          value={message._id === openQuestionRowId}
        >
        <ChatMessage
          message={message}
          updateFold={updateFold}
          taskThread={updateFolds.threads.get(message._id)}
          animateIn={!isBacklog && rowsAnimateIn}
          repo={repo}
          joinsNext={joinsNext}
          joinsPrevious={joinsPrevious}
          isOtherUser={isOtherUser}
          senderFirstName={senderFirstName}
          sender={
            isOtherUser && message.userId
              ? teammates.byId.get(message.userId)
              : undefined
          }
          bubbleChat={bubbleChat}
          midTurnSends={
            midTurn && message.role === "assistant"
              ? sendsDuring(midTurn, message._id)
              : undefined
          }
          turnModel={precedingUser?.model}
          turnReasoningLevel={precedingUser?.reasoningLevel}
          turnCredentialSourceLabel={precedingUser?.credentialSourceLabel}
          streamingActivity={
            isStreamingTarget ? deferredStreamingActivity : undefined
          }
          streamingContent={isStreamingTarget ? streamingContent : undefined}
          onOpenFile={onOpenFile}
          onRetryTurn={
            hasInlineRetry(message.errorType) ? handleRetryTurn : undefined
          }
          precedingUser={precedingUser}
          citeHighlight={citations?.highlightedMessageId === message._id}
          linkHighlight={message._id === linkedMessageId}
          onFork={
            onForkTranscript && canForkMessage(message)
              ? setForkThroughId
              : undefined
          }
          onQuoteReply={
            composerShown && canQuoteMessage(message) ? quoteReply : undefined
          }
          onReply={
            onOpenThread && canForkMessage(message) ? onOpenThread : undefined
          }
          belowContent={renderChatUiPanels(
            panelPlacement.byMessageId.get(message._id) ?? [],
          )}
          artifacts={renderTurnOutput(message._id)}
          canRate={chatParentId !== undefined && message.role === "assistant"}
          feedbackSentiment={
            feedback.mineByMessageId.get(message._id)?.sentiment
          }
          feedbackComment={feedback.mineByMessageId.get(message._id)?.comment}
        />
        </OpenQuestionShownElsewhereContext>
        {waitingSends?.some((id) => id === message._id) ? (
          <p
            className={cn(
              "-mt-2 text-xs text-muted-foreground",
              isOtherUser ? "pl-8" : "text-right",
            )}
          >
            Waiting
          </p>
        ) : null}
        {message._id === questionAnchorId ? inlineQuestion : null}
        <TaskEventLines
          events={taskEvents.afterRow.get(message._id) ?? []}
        />
      </div>
    );
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col" data-chat-pane="" data-chat-ready={!isLoadingMessages && !chatDataLoading || undefined}>
      <ThreadFindBar
        documents={findDocuments}
        onQueryChange={revealFirstFindMatch}
        jumpKey={findJumpKey}
        scopeKey={windowFirstId}
      />
      <Conversation
        className="flex-1 min-h-0"
        resize={streamingTargetId ? "smooth" : "instant"}
      >
        <ConversationContent
          className={cn("p-3 pb-12 max-w-3xl mx-auto w-full", messageGap)}
          scrollClassName={
            transcriptShown && !backlogReady
              ? "[container-type:size] [overflow-anchor:none] [scrollbar-color:transparent_transparent]"
              : "[container-type:size] [overflow-anchor:none]"
          }
        >
          {!showTranscript ? (
            displayMessages.length === 0 && transcriptTail && !chatDataLoading ? (
              <div className="flex min-h-[calc(100cqh-3.75rem)] flex-col justify-end">
                {transcriptTail}
              </div>
            ) : isLoadingMessages ||
              chatDataLoading ||
              displayMessages.length > 0 ? (
              <ChatTranscriptLoading />
            ) : emptyState ? (
              emptyState
            ) : (
              <ChatEmptyState
                title={emptyStateTitle}
                description={emptyStateDescription}
                {...(onStartSandbox
                  ? {
                      action: {
                        label: SANDBOX_CHAT_COPY.wakeAction,
                        onClick: onStartSandbox,
                      },
                    }
                  : {})}
              />
            )
          ) : lastUserMessageIndex < 0 ? (
            <>
              {displayMessages.map((message) => renderMessage(message))}
              {typingRow}
            </>
          ) : (
            <>
              {backlogReady &&
              (windowStart > 0 ||
                ownWindow?.anchor !== undefined ||
                hasOlderHistory) ? (
                <ChatEarlierTurnsLoader
                  key={`${windowFirstId}:${displayMessages[0]?._id}`}
                  anchor={ownWindow?.anchor}
                  onReach={
                    !isRouteActive
                      ? undefined
                      : windowStart > 0
                        ? loadEarlierTurns
                        : hasOlderHistory
                          ? onLoadOlderHistory
                          : undefined
                  }
                />
              ) : null}
              {displayMessages
                .slice(renderedFrom)
                .map((message, index) =>
                  renderMessage(
                    message,
                    renderedFrom + index < lastUserMessageIndex,
                  ),
                )}
              {recapCard}
              {typingRow}
            </>
          )}
          {showTranscript ? (
            <>
              {lastUserMessageIndex < 0 ? recapCard : null}
              {questionAnchorId === undefined ? inlineQuestion : null}
              {transcriptTail}
            </>
          ) : null}
          {showTranscript || (displayMessages.length === 0 && !chatDataLoading) ? (
            <>
              {renderChatUiPanels(panelPlacement.trailing)}
              {turnOutputPlacement.trailing.map((output) => output.node)}
            </>
          ) : null}
        </ConversationContent>
        {newBoundaryId ? (
          <ChatNewMessagesPill
            key={newBoundaryId}
            count={newMessageIds.length}
            visible={newDivider.status === "above"}
            onJump={jumpToNewDivider}
          />
        ) : null}
        <ConversationScrollButton resetKey={conversationId} className="-mb-2" />
        <ChatBottomPin
          glide={streamingTargetId !== undefined && rowsAnimateIn}
        />
        {backlogReady && linkedMessageId !== undefined ? (
          <ChatMessageScroll
            key={linkedMessageId}
            messageId={linkedMessageId}
            block="center"
          />
        ) : null}
        {ownWindow?.scrollTo ? (
          <ChatMessageScroll
            key={ownWindow.scrollTo.messageId}
            messageId={ownWindow.scrollTo.messageId}
            block="start"
            smooth
          />
        ) : null}
        {backlogReady && showJumpRail ? (
          <ChatJumpRail
            messages={jumpRailTicks}
            renderedFromId={windowFirstId}
            onRevealMessage={revealMessage}
            formatPreview={tokenizedToDisplayText}
          />
        ) : null}
        {isArchived ? null : (
          <AssistantCiteToolbar chatParentId={chatParentId} />
        )}
      </Conversation>
      {isArchived ? archivedBar : (
        <AnimatePresence mode="wait" initial={false}>
          {dockedQuestions ? (
            <m.div
              key="question-dock"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={tokenTransition.base}
            >
              <ChatQuestionDock
                questions={dockedQuestions}
                onAnswer={handleQuestionAnswer}
                {...(blockingQuestions
                  ? { onAnswerStructured: handleBlockingAnswer }
                  : {})}
                isLoading={isAnsweringQuestion}
              />
            </m.div>
          ) : (
            <m.div
              key="composer"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={tokenTransition.base}
            >
              <ChatComposer
                repo={repo}
                chatParentId={chatParentId}
                mentionEva={repo !== undefined}
                typing={typing}
                queuedMessages={queuedMessages}
                queueLabel={queueLabel}
                heldFollowUps={heldFollowUps}
                messageHistory={messageHistory}
                isExecuting={isExecuting}
                isInputDisabled={isInputDisabled}
                disabledReason={disabledReason}
                onStartSandbox={onStartSandbox}
                placeholder={placeholder}
                modelPicker={modelPicker}
                onSend={sendWithPendingContext}
                onCancel={onCancel}
                sendsInstantly={sendsInstantly}
                canStop={canStop}
                preInputContent={
                  <>
                    <PendingSnapshotChips />
                    <PendingWebMcpChips />
                    <PendingPullRequestChips />
                    {preInputContent}
                  </>
                }
                statusChips={composerChips}
                streamingActivity={deferredStreamingActivity}
                streamingTurnId={streamingTargetId}
                usageMeter={usageMeter}
                underCardLeading={underCardLeading}
                draft={draft}
                localDraft={localDraft}
                isDraftLoading={isDraftLoading}
                hasPendingContext={hasComposerContext}
                allowEmptySubmit={allowEmptySubmit}
                predictionTarget={predictionTarget}
                asks={
                  asksChatId
                    ? { chatId: asksChatId, onShow: showMessage, onOpenThread }
                    : undefined
                }
              />
            </m.div>
          )}
        </AnimatePresence>
      )}
      <MessageForkDialog
        prefix={
          forkThroughId === null
            ? null
            : hasOlderHistory && chatParentId
              ? (serverForkPrefix ?? null)
              : collectForkPrefix(
                  displayMessages.map((message) => ({
                    id: message._id,
                    role: message.role,
                    content: message.content,
                    isSystemAlert: message.isSystemAlert,
                  })),
                  forkThroughId,
                )
        }
        open={forkThroughId !== null}
        onOpenChange={(open) => {
          if (!open) setForkThroughId(null);
        }}
        onConfirm={
          onForkTranscript
            ? async (prefix) => {
                await onForkTranscript({
                  throughMessageId: prefix.throughMessageId,
                  title: forkThreadTitle(prefix),
                  prompt: formatForkPrompt(prefix),
                });
              }
            : undefined
        }
      />
    </div>
  );
}
