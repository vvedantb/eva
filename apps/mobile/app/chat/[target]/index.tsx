import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import {
  api,
  findUsageLimitHold,
  getAIModelProvider,
  isHeldByUsageLimit,
  normalizeAIModel,
  type Id,
} from "@eva/backend";
import { groupChatFeedback } from "@eva/shared/chatFeedback";
import {
  findNewMessageIds,
  useChatReadState,
  useChatRecap,
} from "@eva/shared/chatReadState";
import { findDayBoundaryIds } from "@eva/shared/dayLabel";
import { sendsInstantly } from "@eva/shared/instantSend";
import {
  buildPrecedingUserTurns,
  chatStreamingEntityId,
  collectForkPrefix,
  findStreamingTargetMessage,
  forkThreadTitle,
  formatForkPrompt,
  hasInlineRetry,
  isChatTurnExecuting,
  isOtherUserChatMessage,
  messageAttachments,
  type ResolvedMediaEntry,
  appendReviewCommentsToPrompt,
  prNumberFromGithubUrl,
  SANDBOX_CHAT_COPY,
  sandboxChatEmptyState,
  sandboxComposerState,
  type SessionMenuAction,
  tokenizedToDisplayText,
  turnErrorTitle,
  visibleChatMessages,
  findBubbleGroups,
  findUpdateFolds,
  foldDividerRow,
  type TaskThread,
  isSystemSentMessage,
  BUBBLE_CHAT_NAME,
  EVA_MENTION_ITEM,
  archiveCopy,
} from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { placeTaskEvents, useTaskEvents } from "@eva/shared/taskEvents";
import { turnCheckpoint } from "@eva/shared/turnCheckpoint";
import { chatTypers, chatTypingRoom } from "@eva/shared/typingPresence";
import { isUsageLimitFailure } from "@eva/shared/usageLimitRecovery";
import {
  type MessageReactionControl,
  useMessageReactions,
} from "@eva/shared/messageReactionMutations";
import { canReactTo } from "@eva/shared/messageReactions";
import { messageLinkHref } from "@eva/shared/messageLink";
import {
  ROUTINES_TAB,
  ROUTINES_TAB_LABEL,
  showsProjectTaskPrompt,
} from "@eva/shared/projectView";
import {
  isPendingSession,
  PENDING_COMPOSER_PLACEHOLDER,
  SESSION_PROPERTIES_TAB,
  sessionAwaitsStart,
} from "@eva/shared/quickTaskSessionPage";
import {
  appendCitationsToPrompt,
  canQuoteMessage,
  citeMessage,
} from "@eva/shared/assistantCitation";
import {
  findQuestionAnchorId,
  parsePendingQuestion,
} from "@eva/shared/pendingQuestion";
import {
  formatQuestionAnswers,
  type ParsedQuestion,
} from "@eva/shared/questionAnswers";
import { collectThreadFindDocuments } from "@eva/shared/threadFind";
import {
  IconChevronDown,
  IconLayoutList,
  IconMessageCircle,
  IconPlayerStop,
  IconSearch,
  IconWorld,
  IconMessages,
} from "@tabler/icons-react-native";
import {
  ChoiceQuestion,
  Conversation,
  ConversationEmptyState,
  ConversationDock,
  ConversationList,
  ConversationScrollButton,
  Message,
  MessageContent,
  type MessageMenu,
  PromptInput,
  PromptInputButton,
  Shimmer,
} from "@vvedantb/native-ui/ai";
import { providerLabel } from "@vvedantb/native-ui/brand";
import {
  goBackOrReplace,
  RouterStackPageHeader,
} from "@vvedantb/native-ui/expo-router";
import {
  CenteredSpinner,
  EmptyState,
  Spinner,
  Text,
} from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { toast } from "@vvedantb/native-ui/toast";
import { useConvex, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import * as Clipboard from "expo-clipboard";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useState, type ComponentProps, type ReactNode } from "react";
import { View } from "react-native";
import { openExternalUrl } from "@/openExternalUrl";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AttachButton } from "@/chat/AttachButton";
import { InlineQuestion } from "@/chat/InlineQuestion";
import { formatDuration } from "@eva/shared/duration";
import { useInlineSuggestion } from "@eva/shared/inlineSuggestion";
import {
  AssistantMessage,
  LiveAssistantMessage,
} from "@/chat/AssistantMessage";
import { DayDivider, NewDivider } from "@/chat/DayDivider";
import { MessageReactions } from "@/chat/MessageReactions";
import { ThreadSummary } from "@/chat/ThreadSummary";
import {
  ForwardedAttachments,
  ForwardedTaskMedia,
  SystemLines,
  TaskThreadLine,
} from "@/chat/UpdateFold";
import { TaskEventLines } from "@/chat/TaskEventLines";
import { useAppActive } from "@/ui/appState";
import { UserMessageText } from "@/chat/MentionChip";
import { useChatTeammates } from "@/chat/useChatTeammates";
import {
  PreviewCommentAttachments,
  PreviewCommentPage,
} from "@/chat/PreviewCommentMeta";
import { PreviewCommentContent } from "@/chat/PreviewCommentContent";
import { chatPreviewOpener } from "@/chat/chatPreview";
import { previewCommentDisplay } from "@eva/shared/previewAnnotationDisplay";
import { EVA_TEAMMATE_NAME, isPlainTextReply } from "@eva/shared/evaReply";
import {
  EvaReply,
  EvaTeammateBubble,
  markdownFillsRow,
  TEAMMATE_FOOTER_INSET,
  TEAMMATE_SIDE,
  TeammateBubble,
  TeammateName,
} from "@/chat/TeammateTurn";
import { ProjectChatProvider } from "@/chat/DocLinkText";
import {
  InlineCards,
  TurnOutputs,
  useChatCards,
  type InlineCard,
  type TurnOutput,
} from "@/chat/cards/ChatCards";
import { UserAttachments } from "@/chat/media/UserAttachments";
import { createSeenRows, SeenRowsContext } from "@/chat/cards/seenRows";
import { useChatSend } from "@/chat/useChatSend";
import { useMergePrChip } from "@/chat/useMergePrChip";
import { useResolveConflicts } from "@/chat/useResolveConflicts";
import { SandboxBranchChip } from "@/chat/BranchChips";
import {
  ComposerFooter,
  composerHeader,
  FloatingAttachmentChips,
} from "@/chat/ComposerFooter";
import { ModelChip } from "@/chat/ModelChip";
import { ChatHeader, type MenuEntry } from "@/chat/ChatHeader";
import { ThreadFindBar } from "@/chat/ThreadFindBar";
import {
  SandboxControl,
  SandboxErrorBanner,
  useSessionSandbox,
} from "@/chat/SandboxControl";
import { UsageButton } from "@/chat/UsageSheet";
import { BackgroundAgentsChip } from "@/chat/BackgroundAgentsChip";
import { QueuedMessagesPanel } from "@/chat/QueuedMessagesPanel";
import { ComposerTasksPanel } from "@/chat/ComposerTasksPanel";
import { RecapCard } from "@/chat/RecapCard";
import { GoalBanner } from "@/chat/GoalBanner";
import { PublishRecoveryBanner } from "@/chat/PublishRecoveryBanner";
import { AddToBoardChip, ProjectAddToBoardChip } from "@/chat/AddToBoardChip";
import { MarkDoneChip } from "@/chat/MarkDoneChip";
import { SystemAlertRow } from "@/chat/SystemAlertRow";
import { useNow } from "@/ui/clock";
import { useMessageMenu } from "@/chat/MessageHoldMenu";
import {
  TurnChangesChip,
  useTurnRestore,
  type TurnChangesTarget,
} from "@/chat/TurnChangesChip";
import { UsageLimitRecoveryCard } from "@/chat/UsageLimitRecovery";
import { MentionMenu } from "@/chat/MentionMenu";
import { MessageDetails, type Sentiment } from "@/chat/MessageDetails";
import { SwipeDetailsProvider, SwipeDetailsRow } from "@/chat/SwipeDetailsRow";
import { ChatAsksPanel } from "@/chat/ChatAsksPanel";
import {
  PendingQuotesPanel,
  type Quotes,
  ReplyQuote,
  useQuotes,
} from "@/chat/Quotes";
import { ComposerSuggestions } from "@/chat/ComposerSuggestions";
import { PendingReviewCommentChips } from "@/chat/PendingReviewCommentChips";
import { BackgroundProcessesChip } from "@/chat/BackgroundProcessesChip";
import { useSkillSuggestions } from "@/chat/useSkillSuggestions";
import { toReviewComment, usePendingLineComments } from "@/diff/prDiffStore";
import { useAttachments } from "@/chat/useAttachments";
import { type Chat, useChatModelPick } from "@/chat/useChatModelPick";
import { TypingBubble } from "@/chat/TypingIndicator";
import { ThreadTurnStatus } from "@/chat/ThreadTurnStatus";
import { useDraftSync } from "@/chat/useDraftSync";
import { useTypingPresence } from "@/chat/useTypingPresence";
import { useMentionComposer } from "@/chat/useMentionComposer";
import { WEB_URL } from "@/config";
import { useSessionActions } from "@/sessions/useSessionActions";
import { Routines } from "@/routines/Routines";
import { SessionPromptCard } from "@/sessions/SessionPromptCard";
import {
  SessionProperties,
  standaloneSession,
  useSessionTask,
} from "@/sessions/SessionProperties";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { textColor, useScheme } from "@/ui/theme";
import { useChatTranscript } from "@/chat/useChatTranscript";
import {
  ProjectTaskFacts,
  useProjectTaskRow,
} from "@/projects/ProjectTaskFacts";
import { useComposerPrediction } from "@/chat/useComposerPrediction";
import { useQueueSwitchGuard } from "@/chat/useQueueSwitchGuard";
import { PreviewCommentsSheet } from "@/chat/PreviewCommentsSheet";
import { RoutedThreadsBanner } from "@/routed/RoutedThreadsBanner";
import { useChatCompletionHint } from "@/chat/useCompletionHint";

type PendingQuestion = NonNullable<
  FunctionReturnType<typeof api.pendingQuestions.getActive>
>;

const HEADER_HIDDEN_ACTIONS: ReadonlySet<SessionMenuAction> = new Set([
  "copyLink",
]);

const SESSION_TABS = [
  { value: "chat", label: "Chat" },
  { value: SESSION_PROPERTIES_TAB, label: "Properties" },
  { value: ROUTINES_TAB, label: ROUTINES_TAB_LABEL },
] as const;

export default function ChatScreen() {
  const { target, tab: tabParam } = useLocalSearchParams<{
    target: string;
    tab?: string;
  }>();
  const router = useRouter();
  const scheme = useScheme();
  const chat = useQuery(api.chats.get, { target });
  const parentId = chat?.parentId;
  const transcript = useChatTranscript(parentId);
  const messages: ChatMessage[] | undefined = transcript.messages;
  const convex = useConvex();
  const turn = useQuery(
    api.turns.getChatStatus,
    parentId ? { entityId: parentId } : "skip",
  );
  const chatQuestion = useQuery(
    api.pendingQuestions.getActive,
    parentId ? { entityId: parentId } : "skip",
  );
  const pinned = useQuery(
    api.pendingQuestions.getPinned,
    parentId ? { entityId: parentId } : "skip",
  );
  const ownSession = standaloneSession(chat);
  const sessionRow = useQuery(
    api.sessions.get,
    ownSession ? { id: ownSession.id } : "skip",
  );
  const feedbackRows = useQuery(
    api.feedback.listForChat,
    parentId ? { parentId } : "skip",
  );
  const taskEventRows = useTaskEvents(parentId);
  const focused = useIsFocused();
  const appActive = useAppActive();
  const { newSinceAt } = useChatReadState({
    parentId,
    active: focused && appActive,
  });
  const me = useQuery(api.auth.me, {});
  const {
    recap,
    dismiss: dismissRecap,
    rate: rateRecap,
  } = useChatRecap({
    parentId,
    active: focused && appActive,
    messages: messages ?? [],
    currentUserId: me ?? undefined,
  });
  const sandbox = useSessionSandbox(ownSession?.id);
  const threadTurn = useQuery(
    api.messages.openThreadTurn,
    parentId ? { parentId } : "skip",
  );
  const pending = threadTurn ? null : chatQuestion;
  const teammates = useChatTeammates(
    messages ?? [],
    me ?? undefined,
    parentId ?? null,
  );
  const stop = useMutation(api.chats.stop);
  const startSession = useMutation(api.chats.start);
  const rate = useMutation(api.feedback.rateTurn);
  const send = useChatSend();
  const simpleChatActivity = useSimpleViewPart("chatActivity");
  const hideGitDetails = useSimpleViewPart("gitDetails");
  const simpleSandboxControls = useSimpleViewPart("sandboxControls");
  const sessionActions = useSessionActions({
    onMarkedDone: () => goBackOrReplace(router, "/sessions"),
    sessionId: ownSession?.id,
  });

  const liveReplyId = findStreamingTargetMessage(messages ?? [])?._id;
  const visible = visibleChatMessages(
    messages ?? [],
    simpleChatActivity,
  ).filter((message) =>
    message.isSystemAlert === true
      ? message.content.trim() !== ""
      : message.content.trim() !== "" ||
        (message.role === "assistant" &&
          (message.activityLog ||
            (message.media?.length ?? 0) > 0 ||
            message.stopped === true)) ||
        (message.role === "user" && messageAttachments(message).length > 0) ||
        message._id === liveReplyId,
  );
  const { mineByMessageId: mine, agentReports } = groupChatFeedback(
    feedbackRows ?? [],
    me ?? undefined,
  );
  const {
    cards,
    outputs,
    loading: cardsLoading,
  } = useChatCards(
    parentId,
    visible,
    agentReports,
    transcript.hasOlder,
    chat?.repoId,
    chat?.project?.id,
  );
  const [seenRows] = useState(createSeenRows);
  const restore = useTurnRestore();
  const messageMenu = useMessageMenu(restore.request);
  const messageReactions = useMessageReactions(me ?? undefined, () =>
    toast.error("Couldn't save the reaction"),
  );
  const quotes = useQuotes();
  const [find, setFind] = useState<{
    target: string;
    activeId: string | null;
  } | null>(null);
  const previewChatId = chat?.session?.chatId ?? chat?.project?.sessionChatId;
  const previewComments =
    useQuery(
      api.previewComments.list,
      previewChatId ? { chatId: previewChatId } : "skip",
    ) ?? [];
  const [previewCommentsOpen, setPreviewCommentsOpen] = useState(false);
  const findOpen = find !== null && find.target === target;
  const findActiveId = findOpen ? find.activeId : null;
  const [shownQuoteId, setShownQuoteId] = useState<string | null>(null);
  const showQuoted = (messageId: string) => {
    setShownQuoteId(messageId);
    setTimeout(
      () =>
        setShownQuoteId((current) => (current === messageId ? null : current)),
      1600,
    );
  };
  const projectTask = useProjectTaskRow(chat);
  const sessionTask = useSessionTask(chat ?? undefined);
  const awaitsStart =
    sessionTask.kind === "task" && sessionAwaitsStart(sessionTask.task);
  const runFacts = useQuery(
    api.sessions.getRunFacts,
    awaitsStart && sessionTask.kind === "task"
      ? { sessionId: sessionTask.task._id }
      : "skip",
  );
  const loadingRunFacts = awaitsStart && runFacts === undefined;
  const pickedTab = SESSION_TABS.find(
    (option) => option.value === tabParam,
  )?.value;

  if (chat === undefined || chat === null || sessionTask.kind === "loading") {
    return (
      <View className="flex-1">
        <RouterStackPageHeader title="Chat" />
        {chat !== null ? (
          <CenteredSpinner label="Loading chat" />
        ) : (
          <EmptyState
            icon={IconMessageCircle}
            title="Chat not found"
            description="It was deleted, or you no longer have access."
          />
        )}
      </View>
    );
  }

  const working = isChatTurnExecuting({ status: turn, messages });
  const tab = sessionTask.kind === "task" ? (pickedTab ?? "chat") : "chat";
  const pendingTask =
    sessionTask.kind === "task" &&
    isPendingSession(sessionTask.task, runFacts?.hasRuns)
      ? sessionTask.task
      : undefined;
  const { canReply } = chat;
  const sandboxAwake = ownSession ? sandbox.isActive : chat.sandboxActive;
  const empty = sandboxChatEmptyState({
    isSandboxActive: sandboxAwake,
    isSandboxStopping: sandbox.isStopping,
    isSandboxToggling: sandbox.isToggling,
    activeTitle: "No messages yet. Start the conversation!",
  });
  const emptyTitle = empty.title;
  const emptyDescription = sandboxAwake ? "" : empty.description;
  const closedReason = chat.archived
    ? archiveCopy(chat.archived).readOnly
    : undefined;
  const streamingEntityId =
    parentId && !threadTurn ? chatStreamingEntityId(parentId) : undefined;
  const dayStarts = findDayBoundaryIds(visible);
  const newBoundaryId = findNewMessageIds(
    visible,
    newSinceAt,
    me ?? undefined,
  )[0];
  const dividerIds =
    newBoundaryId === undefined
      ? dayStarts
      : new Set([...dayStarts, newBoundaryId]);
  const updateFolds = findUpdateFolds(visible);
  const shownRows = visible.filter(
    (message) => !updateFolds.hidden.has(message._id),
  );
  const taskEvents = placeTaskEvents(
    shownRows,
    taskEventRows ?? [],
    transcript.hasOlder,
  );
  const bubbleGroups = findBubbleGroups(visible, {
    currentUserId: me ?? undefined,
    assistantBubbles: chat.project !== undefined,
    breaksBefore: new Set([...dividerIds, ...taskEvents.breaksBefore]),
  });
  const newestFirst = [...visible].reverse();
  const transcriptLoading =
    parentId !== undefined &&
    (messages === undefined ||
      cardsLoading ||
      feedbackRows === undefined ||
      teammates.loading);
  const listRows = transcriptLoading
    ? []
    : newestFirst.filter((message) => !updateFolds.hidden.has(message._id));
  const precedingUserTurns = buildPrecedingUserTurns(messages ?? []);
  const questions = pending ? parsePendingQuestion(pending.payload) : null;
  const pinnedQuestions = pinned ? parsePendingQuestion(pinned.payload) : null;
  const inlineQuestion =
    pinned && pinnedQuestions && parentId && canReply && !transcriptLoading ? (
      <View className={THREAD_INSET}>
        <InlineQuestion
          key={pinned.askedAt}
          target={chat.target}
          parentId={parentId}
          askedAt={pinned.askedAt}
          questions={pinnedQuestions}
        />
      </View>
    ) : null;
  const questionAnchorId = pinned
    ? findQuestionAnchorId(shownRows, pinned.askedAt)
    : undefined;
  const savedRaw = visible[visible.length - 1]?.pendingQuestion;
  const savedQuestions = parsePendingQuestion(savedRaw);
  const savedQuestion =
    savedRaw && savedQuestions
      ? { raw: savedRaw, questions: savedQuestions }
      : null;
  const openQuestionRowId =
    pinnedQuestions || questions || savedQuestion
      ? (questionAnchorId ??
        shownRows.filter((row) => row.role === "assistant").at(-1)?._id)
      : undefined;
  const newestMessage = messages?.[messages.length - 1];
  const webUrl = (path: string) => `${WEB_URL}${path}`;
  const sessionTarget = ownSession
    ? {
        sessionId: ownSession.id,
        title: ownSession.title,
        archived: ownSession.archived,
        webPath: chat.webPath,
        branchName: chat.intendedBranch,
        prUrl: chat.prUrl,
        prState: sessionRow?.prState,
        repoId: chat.repoId,
        sandboxId: sessionRow?.sandboxId,
        isExecuting: working,
        board: sessionRow ?? undefined,
        hasUnpushedWork:
          sessionRow?.status === "active" &&
          ((sessionRow.sandboxGitSync?.uncommittedFiles ?? 0) > 0 ||
            (sessionRow.sandboxGitSync?.unpushedCommits ?? 0) > 0),
      }
    : null;

  const handleStop = () => {
    stop({ target: chat.target }).catch(() => toast.error("Couldn't stop Eva"));
  };
  const stopTurn =
    working && !sendsInstantly(chat.kind) ? handleStop : undefined;

  const forkPrefix = (messageId: string) =>
    transcript.hasOlder && parentId
      ? convex.query(api.messages.forkPrefixByParent, {
          parentId,
          throughMessageId: messageId,
        })
      : Promise.resolve(
          collectForkPrefix(
            visible.map((message) => ({
              id: message._id,
              role: message.role,
              content: message.content,
              isSystemAlert: message.isSystemAlert,
            })),
            messageId,
          ),
        );
  const handleFork = async (messageId: string) => {
    try {
      const prefix = await forkPrefix(messageId);
      if (!prefix) return;
      const { sessionId } = await startSession({
        repoId: chat.repoId,
        prompt: formatForkPrompt(prefix),
        title: forkThreadTitle(prefix),
      });
      router.push({
        pathname: "/chat/[target]",
        params: { target: sessionId },
      });
    } catch {
      toast.error("Couldn't fork the chat");
    }
  };
  const forkFrom = ownSession
    ? (messageId: string) => void handleFork(messageId)
    : undefined;
  const rateReply = (
    messageId: ChatMessage["_id"],
    sentiment: Sentiment | null,
  ) => {
    rate({ messageId, sentiment }).catch(() =>
      toast.error("Couldn't save your rating"),
    );
  };

  const turnFor = (message: ChatMessage): TurnChangesTarget | undefined => {
    const checkpoint =
      ownSession && !hideGitDetails ? turnCheckpoint(message) : null;
    return checkpoint && ownSession
      ? {
          checkpoint,
          messageId: message._id,
          sessionId: ownSession.id,
          repoId: chat.repoId,
          target,
          sandboxRunning: chat.sandboxActive,
        }
      : undefined;
  };
  const changesFor = (message: ChatMessage) => {
    const turn = turnFor(message);
    return turn ? <TurnChangesChip turn={turn} /> : null;
  };
  const openWebChat = () => void openExternalUrl(webUrl(chat.webPath));
  const retryFor = (messageId: string) => {
    const prompt = precedingUserTurns.get(messageId);
    if (!canReply || !prompt) return undefined;
    return () => {
      send({
        target: chat.target,
        message: prompt.content,
        attachmentStorageIds: prompt.attachmentStorageIds,
      }).catch(() => toast.error("Couldn't send your message"));
    };
  };
  const canOpenThread = (message: {
    isSystemAlert?: boolean;
    content: string;
  }) => message.isSystemAlert !== true && message.content.trim() !== "";
  const openThread = (rootId: string) =>
    router.push({
      pathname: "/chat/[target]/thread/[rootId]",
      params: { target, rootId },
    });
  const reactionsFor = (message: ChatMessage) =>
    canReactTo(message) && message._id !== liveReplyId
      ? messageReactions(message._id, message.reactions)
      : undefined;
  const menuFor = (messageId: string) => {
    const message = visible.find((entry) => entry._id === messageId);
    if (!message) return { actions: [] };
    const composerShown = canReply && !pending && !savedQuestion;
    return messageMenu({
      text: message.content,
      link: webUrl(messageLinkHref(chat.webPath, message._id)),
      reactions: reactionsFor(message),
      rating:
        message.role === "assistant"
          ? {
              sentiment: mine.get(message._id)?.sentiment,
              onRate: (next) => rateReply(message._id, next),
            }
          : undefined,
      onFork: forkFrom ? () => forkFrom(message._id) : undefined,
      onRetry: hasInlineRetry(message.errorType)
        ? retryFor(message._id)
        : undefined,
      turn: turnFor(message),
      onSelectText:
        message.role === "assistant" &&
        composerShown &&
        message.content.trim() !== ""
          ? () => quotes.select(message._id, message.content)
          : undefined,
      onQuoteReply:
        composerShown && canQuoteMessage(message)
          ? () => {
              const citation = citeMessage(message, {
                currentUserId: me,
                teammates: teammates.byId,
              });
              if (citation) quotes.add(citation);
            }
          : undefined,
      onReply: canOpenThread(message)
        ? () => openThread(message._id)
        : undefined,
    });
  };
  const findDocuments = collectThreadFindDocuments(
    visible.map((message) => ({
      id: message._id,
      text: tokenizedToDisplayText(message.content),
      skip: message.isSystemAlert === true,
    })),
  );
  const leadingMenu: MenuEntry[] = [
    {
      label: "Find in chat",
      icon: IconSearch,
      onSelect: () => setFind({ target, activeId: null }),
    },
  ];
  const tasksProjectId = chat.project?.id ?? projectTask?.projectId;
  if (tasksProjectId) {
    leadingMenu.push({
      label: "Tasks",
      icon: IconLayoutList,
      onSelect: () =>
        router.push({
          pathname: "/project/[projectId]",
          params: {
            projectId: tasksProjectId,
            repo: chat.repoId,
            tab: "coordinator",
          },
        }),
    });
  }
  const openPreviewPage = chatPreviewOpener(chat);
  if (openPreviewPage) {
    leadingMenu.push({
      label: "Open preview",
      icon: IconWorld,
      onSelect: () => openPreviewPage(sessionRow?.previewPath),
    });
  }
  if (previewComments.length > 0) {
    leadingMenu.push({
      label: `Preview comments (${previewComments.length})`,
      icon: IconMessages,
      onSelect: () => setPreviewCommentsOpen(true),
    });
  }
  const panelReply =
    canReply && chat.sandboxActive
      ? (message: string) => {
          send({ target: chat.target, message }).catch(() =>
            toast.error("Couldn't send your message"),
          );
        }
      : undefined;

  return (
    <ProjectChatProvider
      value={
        chat.project && chat.repoId
          ? { projectId: chat.project.id, repoId: chat.repoId }
          : null
      }
    >
      <View className="flex-1">
        <ChatHeader
          repoId={chat.repoId}
          repoLabel={chat.repoLabel}
          title={chat.title}
          onBack={() => goBackOrReplace(router)}
          onOpenWeb={openWebChat}
          onCopyLink={() => void Clipboard.setStringAsync(webUrl(chat.webPath))}
          onStop={stopTurn}
          leadingItems={leadingMenu}
          usage={<UsageButton chat={chat} />}
          sandbox={
            pendingTask ? undefined : (
              <SandboxControl sandbox={sandbox} working={working} />
            )
          }
          subtitle={
            projectTask ? <ProjectTaskFacts task={projectTask} /> : undefined
          }
          sessionMenu={
            sessionTarget
              ? {
                  groups: sessionActions
                    .actionsFor(sessionTarget)
                    .map((group) =>
                      group.filter(
                        (action) => !HEADER_HIDDEN_ACTIONS.has(action),
                      ),
                    ),
                  onSelect: (action) =>
                    sessionActions.run(action, sessionTarget),
                  itemFor: sessionActions.itemFor,
                }
              : undefined
          }
        />
        {sessionTask.kind === "task" ? (
          <View className="px-4 pb-2">
            <SegmentedTabs
              value={tab}
              options={SESSION_TABS}
              onChange={(next) => router.setParams({ tab: next })}
            />
          </View>
        ) : null}
        {sessionActions.dialogs}
        {sessionTask.kind === "task" && tab === SESSION_PROPERTIES_TAB ? (
          <SessionProperties task={sessionTask.task} repoId={chat.repoId} />
        ) : sessionTask.kind === "task" && tab === ROUTINES_TAB ? (
          <Routines owner={{ kind: "work", sessionId: sessionTask.task._id }} />
        ) : (
          <Conversation>
            <PreviewCommentsSheet
              open={previewCommentsOpen}
              onOpenChange={setPreviewCommentsOpen}
              comments={previewComments}
              repoId={chat.repoId}
              onOpenPage={openPreviewPage}
            />
            {findOpen ? (
              <ThreadFindBar
                documents={findDocuments}
                rowIndex={(messageId) =>
                  listRows.findIndex((message) => message._id === messageId)
                }
                onActiveChange={(activeId) => setFind({ target, activeId })}
                onClose={() => {
                  transcript.reachSearch("");
                  setFind(null);
                }}
                onQueryChange={transcript.reachSearch}
              />
            ) : null}
            <SeenRowsContext.Provider value={seenRows}>
              <SwipeDetailsProvider>
                <ConversationList
                  inverted
                  onViewableItemsChanged={seenRows.onViewableItemsChanged}
                  data={listRows}
                  keyExtractor={(message) => message._id}
                  contentContainerClassName="px-0"
                  ItemSeparatorComponent={MessageGap}
                  onEndReached={transcript.loadOlder}
                  onEndReachedThreshold={0.5}
                  ListFooterComponent={
                    transcript.isLoadingOlder ? (
                      <View className="items-center py-3">
                        <Spinner
                          size="sm"
                          accessibilityLabel="Loading older messages"
                        />
                      </View>
                    ) : undefined
                  }
                  ListEmptyComponent={
                    transcriptLoading ? (
                      <CenteredSpinner label="Loading messages" />
                    ) : (messages?.length ?? 0) === 0 ? (
                      projectTask && showsProjectTaskPrompt(projectTask) ? (
                        <View className={`pt-3 ${THREAD_INSET}`}>
                          <SessionPromptCard
                            task={projectTask}
                            repoId={chat.repoId}
                            readOnly={chat.archived !== undefined}
                          />
                        </View>
                      ) : pendingTask || loadingRunFacts ? undefined : (
                        <ConversationEmptyState
                          icon={IconMessageCircle}
                          title={emptyTitle}
                          description={emptyDescription}
                        />
                      )
                    ) : undefined
                  }
                  ListHeaderComponent={
                    <>
                      {pendingTask && !transcriptLoading ? (
                        <View className={`pt-3 ${THREAD_INSET}`}>
                          <SessionPromptCard
                            task={pendingTask}
                            repoId={chat.repoId}
                            readOnly={pendingTask.deletedAt !== undefined}
                          />
                        </View>
                      ) : null}
                      {recap && visible.length > 0 && !transcriptLoading ? (
                        <View className={`pt-3 ${THREAD_INSET}`}>
                          <RecapCard
                            kind={recap.kind}
                            since={recap.since}
                            text={recap.text}
                            rating={recap.rating?.sentiment}
                            onRate={(next) =>
                              rateRecap(next).catch(() =>
                                toast.error("Couldn't save your rating"),
                              )
                            }
                            onDismiss={dismissRecap}
                          />
                        </View>
                      ) : null}
                      {working &&
                      questions === null &&
                      liveReplyId === undefined ? (
                        <View className={`pt-3 ${THREAD_INSET}`}>
                          <Shimmer>Working…</Shimmer>
                        </View>
                      ) : null}
                      {cards.trailing.length > 0 && !transcriptLoading ? (
                        <View className={`pt-3 ${THREAD_INSET}`}>
                          <InlineCards
                            cards={cards.trailing}
                            rowKey="trailing"
                            onReply={panelReply}
                            onOpenWebChat={openWebChat}
                          />
                        </View>
                      ) : null}
                      {outputs.trailing.length > 0 && !transcriptLoading ? (
                        <View className={`pt-2 ${THREAD_INSET}`}>
                          <TurnOutputs outputs={outputs.trailing} />
                        </View>
                      ) : null}
                      {questionAnchorId === undefined && inlineQuestion ? (
                        <View className="pt-3">{inlineQuestion}</View>
                      ) : null}
                    </>
                  }
                  renderItem={({ item: message }) => {
                    const fromTeammate = isOtherUserChatMessage(
                      message,
                      me ?? undefined,
                    );
                    const updateFold = updateFolds.byLastId.get(message._id);
                    const foldRows = updateFold ?? [message];
                    const eventsAfter =
                      taskEvents.afterRow.get(message._id) ?? [];
                    const eventsBefore =
                      message._id === shownRows[0]?._id
                        ? taskEvents.leading
                        : [];
                    const row = (
                      <ChatMessageRow
                        message={message}
                        updateFold={updateFold}
                        taskThread={updateFolds.threads.get(message._id)}
                        dayRow={foldDividerRow(foldRows, dayStarts)}
                        newStart={foldRows.some(
                          (row) => row._id === newBoundaryId,
                        )}
                        findActive={
                          message._id === findActiveId ||
                          message._id === shownQuoteId
                        }
                        fromTeammate={fromTeammate}
                        evaBubble={chat.project !== undefined}
                        hideOpenQuestion={message._id === openQuestionRowId}
                        joinsPrevious={bubbleGroups.joinsPrevious.has(
                          message._id,
                        )}
                        joinsNext={bubbleGroups.joinsNext.has(message._id)}
                        senderName={
                          fromTeammate &&
                          message.userId &&
                          !bubbleGroups.joinsPrevious.has(message._id)
                            ? teammates.firstNames.get(message.userId)
                            : undefined
                        }
                        teammate={
                          fromTeammate && message.userId
                            ? teammates.byId.get(message.userId)
                            : undefined
                        }
                        live={
                          message._id === liveReplyId
                            ? streamingEntityId
                            : undefined
                        }
                        turn={
                          message.role === "assistant"
                            ? precedingUserTurns.get(message._id)
                            : undefined
                        }
                        menuFor={menuFor}
                        reactions={reactionsFor(message)}
                        cards={cards.byMessageId.get(message._id)}
                        outputs={outputs.byMessageId.get(message._id)}
                        changes={changesFor(message)}
                        onPanelReply={panelReply}
                        onRetryTurn={
                          hasInlineRetry(message.errorType)
                            ? retryFor(message._id)
                            : undefined
                        }
                        onOpenWebChat={openWebChat}
                        onOpenThread={openThread}
                        onOpenPreviewPage={openPreviewPage}
                        quotedRowIndex={(messageId) =>
                          listRows.findIndex((row) => row._id === messageId)
                        }
                        onShowQuoted={showQuoted}
                      />
                    );
                    const question =
                      message._id === questionAnchorId ? inlineQuestion : null;
                    if (
                      eventsAfter.length === 0 &&
                      eventsBefore.length === 0 &&
                      question === null
                    )
                      return row;
                    return (
                      <View className="gap-3">
                        {eventsBefore.length > 0 ? (
                          <View className={THREAD_INSET}>
                            <TaskEventLines events={eventsBefore} />
                          </View>
                        ) : null}
                        {row}
                        {question}
                        {eventsAfter.length > 0 ? (
                          <View className={THREAD_INSET}>
                            <TaskEventLines events={eventsAfter} />
                          </View>
                        ) : null}
                      </View>
                    );
                  }}
                />
              </SwipeDetailsProvider>
            </SeenRowsContext.Provider>
            {restore.dialog}
            {quotes.sheet}
            <ConversationDock
              style={{ backgroundColor: EVA_THEME[scheme].background }}
            >
              {me ? (
                <ChatDock
                  target={target}
                  chat={chat}
                  me={me}
                  working={working}
                  isPending={pendingTask !== undefined}
                  simpleSandboxControls={simpleSandboxControls}
                  pending={pending}
                  questions={questions}
                  savedQuestion={savedQuestion}
                  messagesNewestFirst={newestFirst}
                  canReply={canReply}
                  canRecap={visible.length > 0}
                  closedReason={closedReason}
                  onStop={stopTurn}
                  sessionChips={
                    ownSession ? (
                      <>
                        {sessionRow ? (
                          <AddToBoardChip
                            owner={{ kind: "session", id: ownSession.id }}
                            work={sessionRow}
                          />
                        ) : null}
                        {sessionTarget && !sessionTarget.archived ? (
                          <MarkDoneChip
                            onMarkDone={() => {
                              if (working)
                                void sessionActions.run(
                                  "markDone",
                                  sessionTarget,
                                );
                              else
                                void sessionActions.markDone(
                                  sessionTarget.sessionId,
                                );
                            }}
                          />
                        ) : null}
                      </>
                    ) : chat.project ? (
                      <ProjectAddToBoardChip projectId={chat.project.id} />
                    ) : null
                  }
                  banners={
                    <>
                      <SandboxErrorBanner sandbox={sandbox} />
                      <GoalBanner
                        chatId={
                          chat.session?.chatId ?? chat.project?.sessionChatId
                        }
                        target={chat.target}
                      />
                      <RoutedThreadsBanner
                        sessionId={chat.session?.id ?? chat.project?.sessionId}
                      />
                      {ownSession && canReply ? (
                        <PublishRecoveryBanner
                          sessionId={ownSession.id}
                          newest={newestMessage}
                          isSandboxActive={chat.sandboxActive}
                        />
                      ) : null}
                    </>
                  }
                  panels={
                    <>
                      {threadTurn ? (
                        <ThreadTurnStatus
                          preview={threadTurn.preview}
                          hasQuestion={threadTurn.hasQuestion}
                          onOpen={() => openThread(threadTurn.rootId)}
                        />
                      ) : null}
                      <ComposerTasksPanel
                        streamingEntityId={streamingEntityId}
                        turnId={liveReplyId}
                      />
                      <QueuedMessagesPanel
                        parentId={parentId}
                        isExecuting={working}
                        isSandboxActive={chat.sandboxActive}
                      />
                    </>
                  }
                  usageLimitFailure={
                    isUsageLimitFailure(newestMessage)
                      ? newestMessage.content
                      : undefined
                  }
                  quotes={quotes}
                  onOpenThread={openThread}
                />
              ) : null}
            </ConversationDock>
            <ConversationScrollButton
              label="Scroll to end"
              icon={IconChevronDown}
              showLabel
              insets={{ right: 10 }}
            />
          </Conversation>
        )}
      </View>
    </ProjectChatProvider>
  );
}

function ChatDock({
  target,
  chat,
  me,
  working,
  isPending,
  simpleSandboxControls,
  pending,
  questions,
  savedQuestion,
  messagesNewestFirst,
  canReply,
  canRecap,
  closedReason,
  onStop,
  banners,
  sessionChips,
  panels,
  usageLimitFailure,
  quotes,
  onOpenThread,
}: {
  target: string;
  chat: Chat;
  me: Id<"users">;
  working: boolean;
  isPending: boolean;
  simpleSandboxControls: boolean;
  pending: PendingQuestion | null | undefined;
  questions: ParsedQuestion[] | null;
  savedQuestion: { raw: string; questions: ParsedQuestion[] } | null;
  messagesNewestFirst: ChatMessage[];
  canReply: boolean;
  canRecap: boolean;
  closedReason: string | undefined;
  onStop: (() => void) | undefined;
  banners: ReactNode;
  sessionChips: ReactNode;
  panels: ReactNode;
  usageLimitFailure: string | undefined;
  quotes: Pick<Quotes, "items" | "add" | "remove" | "drop">;
  onOpenThread: (rootId: string) => void;
}) {
  const scheme = useScheme();
  const insets = useSafeAreaInsets();
  const send = useChatSend();
  const answer = useMutation(api.pendingQuestions.answer);
  const requestRecap = useMutation(api.chatRecaps.requestFull);
  const conflicts = useResolveConflicts(chat.session?.id);
  const merging = useMergePrChip(
    chat.session
      ? { kind: "session", sessionId: chat.session.id }
      : chat.project
        ? { kind: "project", projectId: chat.project.id }
        : undefined,
    working,
  );
  const recapParentId = canRecap ? chat.parentId : undefined;
  const [answeredSaved, setAnsweredSaved] = useState<string | null>(null);
  const attachments = useAttachments();
  const ownSession = standaloneSession(chat);
  const draft = useDraftSync(
    ownSession
      ? {
          kind: "sessionChat",
          sessionId: ownSession.id,
          chatId: ownSession.chatId,
        }
      : null,
  );
  const typing = useTypingPresence(chatTypingRoom(chat.parentId ?? target), me);
  const composer = useMentionComposer(
    chat.repoId,
    getAIModelProvider(normalizeAIModel(chat.model)),
    (tokenized) => {
      draft.save(tokenized);
      if (tokenized) typing.onActivity();
    },
    [EVA_MENTION_ITEM],
  );
  draft.pull(composer);
  const suggestions = useSkillSuggestions(composer.skills, composer.text);
  const lastMessageId = messagesNewestFirst[0]?._id;
  const prediction = useComposerPrediction(
    composer.text,
    chat.parentId && !working && lastMessageId
      ? { parentId: chat.parentId, lastMessageId }
      : undefined,
  );
  const completion = useInlineSuggestion(
    composer.text,
    useChatCompletionHint(chat.repoId),
  );
  const modelPick = useChatModelPick(target, chat);
  const router = useRouter();
  const prNumber =
    chat.prUrl === undefined ? undefined : prNumberFromGithubUrl(chat.prUrl);
  const review = usePendingLineComments(
    chat.repoId === undefined || prNumber === undefined
      ? null
      : { repoId: chat.repoId, prNumber },
  );

  const now = useNow(60_000);
  const queueGuard = useQueueSwitchGuard({
    parentId: chat.parentId,
    messagesNewestFirst,
    now,
    pick: modelPick.pick,
    switchAccount: modelPick.switchAccount,
  });
  const usageLimitHold = findUsageLimitHold(messagesNewestFirst, now);
  const usageLimitHeld = isHeldByUsageLimit(
    usageLimitHold,
    normalizeAIModel(chat.model),
    chat.providerAccountId ?? null,
  );
  const composerState = sandboxComposerState({
    isSandboxActive: chat.sandboxActive,
    isSwitchingAccount: modelPick.switching,
    isExecuting: working,
    isUsageLimitHeld: usageLimitHeld,
  });
  const placeholder = working
    ? "Add a follow-up..."
    : isPending && !modelPick.switching
      ? PENDING_COMPOSER_PLACEHOLDER
      : composerState.placeholder === SANDBOX_CHAT_COPY.activePlaceholder
        ? "Ask Eva anything..."
        : composerState.placeholder;

  const handleSend = (text: string) => {
    if (attachments.uploading) {
      toast.error("Wait for the attachments to upload");
      return;
    }
    if (modelPick.switching) {
      toast.error("Wait for the account switch");
      return;
    }
    const attachmentStorageIds = attachments.storageIds;
    const sentComments = review.comments;
    attachments.clear();
    typing.stopTyping();
    const sentQuotes = quotes.items;
    send({
      target: chat.target,
      message: appendReviewCommentsToPrompt(
        appendCitationsToPrompt(composer.tokenize(text), sentQuotes),
        sentComments.map(toReviewComment),
      ),
      attachmentStorageIds,
    }).then(
      () => {
        quotes.drop(sentQuotes);
        for (const comment of sentComments) review.remove(comment.id);
      },
      () => toast.error("Couldn't send your message"),
    );
  };

  const questionDock = (
    key: string,
    asked: ParsedQuestion[],
    onSubmit: (answers: Record<string, string>) => Promise<void>,
  ) => (
    <View
      className="p-3 pr-[22px]"
      style={{ paddingBottom: insets.bottom + 12 }}
    >
      <ChoiceQuestion
        key={key}
        questions={asked}
        buttonWeight="semibold"
        onSubmit={onSubmit}
      />
    </View>
  );
  const saved =
    !pending && savedQuestion && savedQuestion.raw !== answeredSaved && canReply
      ? savedQuestion
      : null;

  return pending && questions ? (
    questionDock(pending.toolUseId, questions, async (answers) => {
      if (!chat.parentId) return;
      try {
        await answer({
          entityId: chat.parentId,
          toolUseId: pending.toolUseId,
          answer: JSON.stringify(answers),
        });
      } catch {
        toast.error("Couldn't submit answer");
      }
    })
  ) : saved ? (
    questionDock(saved.raw, saved.questions, async (answers) => {
      setAnsweredSaved(saved.raw);
      try {
        await send({
          target: chat.target,
          message: formatQuestionAnswers(saved.questions, answers),
          attachmentStorageIds: [],
        });
      } catch {
        setAnsweredSaved(null);
        toast.error("Couldn't send your answer");
      }
    })
  ) : canReply ? (
    <View className="pr-2.5">
      {banners}
      {usageLimitFailure !== undefined &&
      modelPick.pick?.account &&
      modelPick.switchAccount ? (
        <UsageLimitRecoveryCard
          chat={chat}
          failure={usageLimitFailure}
          accounts={modelPick.pick.account.accounts}
          switchAccount={modelPick.switchAccount}
          working={working}
          resumeAt={usageLimitHeld ? usageLimitHold?.resumeAt : undefined}
        />
      ) : null}
      {panels}
      <View className="pl-3">
        <TypingBubble typers={typing.typingUsers} />
      </View>
      <ComposerSuggestions
        onPaste={() => void attachments.paste()}
        skills={suggestions.chips}
        onPickSkill={(item) => {
          composer.insertSkill(item);
          suggestions.dismiss(item.id);
        }}
        prediction={prediction}
        onUsePrediction={composer.setText}
        onResolveConflicts={conflicts.onResolveConflicts}
        merge={merging.merge}
        onRecap={
          recapParentId
            ? () => {
                requestRecap({ parentId: recapParentId }).catch(() =>
                  toast.error("Couldn't recap this chat"),
                );
              }
            : undefined
        }
        completion={completion.suggestion}
        onUseCompletion={(rest) => composer.setText(`${composer.text}${rest}`)}
      />
      <FloatingAttachmentChips attachments={attachments} />
      <ChatAsksPanel
        chatId={chat.session?.chatId ?? chat.project?.sessionChatId}
        quotes={quotes}
        composer={composer}
        onOpenThread={onOpenThread}
      />
      <PendingQuotesPanel quotes={quotes} />
      <PromptInput
        layout="inline"
        shape="pill"
        value={composer.text}
        onChangeText={(next) => {
          composer.setText(next);
          suggestions.noteDraft(next);
        }}
        onSubmit={handleSend}
        menu={
          composer.menu ? (
            <MentionMenu
              menu={composer.menu}
              onPick={composer.pick}
              onDismiss={composer.dismiss}
            />
          ) : null
        }
        placeholder={placeholder}
        onPasteImages={attachments.pasteFiles}
        leading={<AttachButton attachments={attachments} />}
        header={composerHeader(
          composer,
          review.comments.length > 0 ? (
            <PendingReviewCommentChips
              comments={review.comments}
              onOpen={(file) =>
                router.push({
                  pathname: "/chat/[target]/diff",
                  params: { target, file },
                })
              }
              onRemove={review.remove}
            />
          ) : null,
        )}
        toolbar={
          onStop ? (
            <PromptInputButton
              variant="destructive"
              icon={IconPlayerStop}
              label="Stop generating"
              onPress={onStop}
            />
          ) : null
        }
        footer={
          <ComposerFooter
            repoId={chat.repoId}
            composer={composer}
            attachments={attachments}
            leading={
              chat.sandboxBranch && !simpleSandboxControls ? (
                <SandboxBranchChip
                  branch={chat.sandboxBranch}
                  intendedBranch={chat.intendedBranch}
                />
              ) : undefined
            }
            status={
              <>
                <BackgroundAgentsChip
                  chatId={chat.session?.chatId ?? chat.project?.sessionChatId}
                  readOnly={!canReply}
                />
                <BackgroundProcessesChip sessionId={ownSession?.id} />
                {sessionChips}
              </>
            }
            model={
              queueGuard.pick ? (
                <ModelChip repoId={chat.repoId} {...queueGuard.pick} />
              ) : undefined
            }
          />
        }
      />
      {queueGuard.dialog}
      {conflicts.dialog}
      {merging.dialog}
    </View>
  ) : (
    <View>
      <Text
        variant="muted"
        className="px-4 pb-8 pt-3 text-center"
        style={textColor(scheme, "muted")}
      >
        {closedReason ?? "This chat is closed."}
      </Text>
    </View>
  );
}

type ChatMessage = FunctionReturnType<
  typeof api.messages.listByParent
>[number] & {
  media?: ResolvedMediaEntry[];
  attachments?: ResolvedMediaEntry[];
  attachmentUrls?: Array<string | null>;
};

function ChatMessageRow({
  message,
  updateFold,
  taskThread,
  dayRow,
  newStart,
  findActive,
  fromTeammate,
  evaBubble,
  hideOpenQuestion,
  joinsPrevious,
  joinsNext,
  senderName,
  teammate,
  live,
  turn,
  menuFor,
  reactions,
  cards,
  outputs,
  onPanelReply,
  onRetryTurn,
  onOpenWebChat,
  onOpenThread,
  onOpenPreviewPage,
  changes,
  quotedRowIndex,
  onShowQuoted,
}: {
  message: ChatMessage;
  updateFold: ChatMessage[] | undefined;
  taskThread: TaskThread<ChatMessage> | undefined;
  dayRow: ChatMessage | undefined;
  newStart: boolean;
  findActive: boolean;
  fromTeammate: boolean;
  evaBubble: boolean;
  joinsPrevious: boolean;
  joinsNext: boolean;
  senderName: string | undefined;
  teammate: ComponentProps<typeof TeammateBubble>["sender"];
  live: string | undefined;
  onRetryTurn?: () => void;
  turn: ComponentProps<typeof MessageDetails>["turn"];
  menuFor: (messageId: string) => MessageMenu;
  reactions: MessageReactionControl | undefined;
  cards: readonly InlineCard[] | undefined;
  outputs: readonly TurnOutput[] | undefined;
  onPanelReply: ((message: string) => void) | undefined;
  onOpenWebChat: () => void;
  onOpenThread?: (rootId: string) => void;
  onOpenPreviewPage?: (pagePath: string) => void;
  changes?: ReactNode;
  quotedRowIndex: (messageId: string) => number;
  onShowQuoted: (messageId: string) => void;
  hideOpenQuestion: boolean;
}) {
  const scheme = useScheme();
  const findBand = findActive
    ? { backgroundColor: withAlpha(EVA_THEME[scheme].primary, 0.1) }
    : undefined;
  if (message.isSystemAlert === true) {
    return (
      <SwipeDetailsRow className={`gap-3 ${THREAD_INSET}`}>
        {dayRow ? <DayDivider timestamp={dayRow.timestamp} /> : null}
        {newStart ? <NewDivider /> : null}
        <SystemAlertRow
          content={message.content}
          errorDetail={message.errorDetail}
          alertTone={message.alertTone}
          timestamp={message.timestamp}
        />
      </SwipeDetailsRow>
    );
  }
  if (isSystemSentMessage(message)) {
    return (
      <SwipeDetailsRow className={`gap-3 ${THREAD_INSET}`} style={findBand}>
        {dayRow ? <DayDivider timestamp={dayRow.timestamp} /> : null}
        {newStart ? <NewDivider /> : null}
        {taskThread ? (
          <TaskThreadLine thread={taskThread} />
        ) : (
          <SystemLines rows={updateFold ?? [message]} />
        )}
        <ForwardedTaskMedia
          messages={taskThread?.rows ?? updateFold ?? [message]}
        />
        <ForwardedAttachments
          messages={taskThread?.rows ?? updateFold ?? [message]}
        />
      </SwipeDetailsRow>
    );
  }
  const isUser = message.role === "user";
  const failure = isUser
    ? null
    : turnErrorTitle({
        errorType: message.errorType,
        turnModel: turn?.model,
        messageModel: message.model,
        providerLabel,
      });
  const comment = isUser ? previewCommentDisplay(message) : null;
  const attachments = isUser && !comment ? messageAttachments(message) : [];
  const cardList =
    cards && cards.length > 0 ? (
      <InlineCards
        cards={cards}
        rowKey={message._id}
        onReply={onPanelReply}
        onOpenWebChat={onOpenWebChat}
      />
    ) : null;
  const outputList =
    outputs && outputs.length > 0 ? <TurnOutputs outputs={outputs} /> : null;
  const userBody = (
    <>
      {comment ? (
        <PreviewCommentContent
          page={
            <PreviewCommentPage
              comment={comment}
              onOpenPage={onOpenPreviewPage}
            />
          }
          text={<UserMessageText content={comment.text} />}
          attachments={<PreviewCommentAttachments message={message} />}
        />
      ) : (
        <>
          <UserAttachments attachments={attachments} />
          {message.content ? (
            <UserMessageText content={message.content} />
          ) : null}
        </>
      )}
    </>
  );
  const evaTeammate =
    !isUser &&
    live === undefined &&
    !failure &&
    cardList === null &&
    outputList === null &&
    !changes &&
    isPlainTextReply({
      content: message.content,
      activityLog: message.activityLog,
      errorType: message.errorType,
      hasMedia: (message.media?.length ?? 0) > 0,
    });
  const replyBody = isUser ? null : live && evaBubble ? (
    <TypingBubble typers={chatTypers([], BUBBLE_CHAT_NAME.coordinator)} />
  ) : live ? (
    <LiveAssistantMessage streamingEntityId={live} messageId={message._id} />
  ) : (
    <AssistantMessage
      messageId={message._id}
      content={message.content}
      activityLog={message.activityLog}
      duration={
        message.finishedAt
          ? formatDuration(message.timestamp, message.finishedAt)
          : undefined
      }
      hideTrace={evaBubble || evaTeammate}
      hideOpenQuestion={hideOpenQuestion}
      media={message.media}
      failure={failure ? { title: failure, onRetry: onRetryTurn } : undefined}
      stopped={message.stopped === true}
    />
  );
  const evaReply = evaBubble && !isUser;
  const evaTyping = evaReply && live !== undefined;
  const evaFits =
    !failure &&
    !message.replyQuote &&
    !message.media?.length &&
    !markdownFillsRow(message.content);
  const evaModel =
    message.role === "assistant" && turn?.model
      ? { ...turn, model: turn.model }
      : undefined;
  const threadControl =
    onOpenThread && (message.replyCount ?? 0) > 0 ? (
      <ThreadSummary
        rootId={message._id}
        replyCount={message.replyCount ?? 0}
        lastReplyAt={message.lastReplyAt}
        showAnswer={message.annotation !== undefined}
        onPress={() => onOpenThread(message._id)}
      />
    ) : null;
  return (
    <SwipeDetailsRow
      className={`gap-3 ${THREAD_INSET}${joinsPrevious ? " -mt-2" : ""}`}
      style={findBand}
      details={
        message.content.trim() !== "" ? (
          <MessageDetails
            at={message.timestamp}
            finishedAt={
              message.role === "assistant" ? message.finishedAt : undefined
            }
            turn={turn}
          />
        ) : null
      }
    >
      {dayRow ? <DayDivider timestamp={dayRow.timestamp} /> : null}
      {newStart ? <NewDivider /> : null}
      <Message
        from={message.role}
        className={
          message.role === "user" || evaTeammate
            ? evaBubble
              ? "max-w-[70%] gap-0.5"
              : "gap-0.5"
            : "max-w-full gap-0.5"
        }
        style={fromTeammate || evaTeammate ? TEAMMATE_SIDE : undefined}
        menu={() => menuFor(message._id)}
      >
        {senderName ? (
          <TeammateName name={senderName} at={message.timestamp} />
        ) : null}
        {evaTeammate && !joinsPrevious ? (
          <TeammateName
            name={EVA_TEAMMATE_NAME}
            at={message.timestamp}
            model={evaModel}
          />
        ) : null}
        {evaReply && !evaTeammate && !evaTyping && !joinsPrevious ? (
          <TeammateName
            name={EVA_TEAMMATE_NAME}
            at={message.timestamp}
            model={evaModel}
          />
        ) : null}
        {fromTeammate ? (
          <TeammateBubble sender={teammate} joinsNext={joinsNext}>
            {userBody}
          </TeammateBubble>
        ) : evaTeammate ? (
          <EvaTeammateBubble
            joinsNext={joinsNext}
            fill={markdownFillsRow(message.content)}
          >
            {message.replyQuote ? (
              <ReplyQuote
                quote={message.replyQuote}
                rowIndex={quotedRowIndex}
                onShown={onShowQuoted}
              />
            ) : null}
            {replyBody}
          </EvaTeammateBubble>
        ) : evaTyping ? (
          replyBody
        ) : evaReply ? (
          <EvaReply fit={evaFits} joinsNext={joinsNext}>
            {message.replyQuote && !live ? (
              <ReplyQuote
                quote={message.replyQuote}
                rowIndex={quotedRowIndex}
                onShown={onShowQuoted}
              />
            ) : null}
            {replyBody}
          </EvaReply>
        ) : (
          <MessageContent
            bubble="tint"
            className={isUser ? undefined : "px-1 py-2"}
          >
            {isUser ? userBody : replyBody}
          </MessageContent>
        )}
        {isUser && cardList ? (
          <View className="mt-1 w-full">{cardList}</View>
        ) : null}
        {outputList}
        {!isUser && cardList ? <View className="mt-2">{cardList}</View> : null}
        {changes ? <View className="mt-1 px-1">{changes}</View> : null}
        {reactions ? (
          <MessageReactions
            reactions={reactions}
            className={`mt-1 ${fromTeammate || evaTeammate ? TEAMMATE_FOOTER_INSET : isUser ? "self-end" : "pl-1"}`}
          />
        ) : null}
        {threadControl ? (
          <View
            className={
              fromTeammate || evaTeammate
                ? TEAMMATE_FOOTER_INSET
                : evaReply
                  ? "pl-1"
                  : "self-end"
            }
          >
            {threadControl}
          </View>
        ) : null}
      </Message>
    </SwipeDetailsRow>
  );
}

const THREAD_INSET = "pl-[22px] pr-8";

function MessageGap() {
  return <View className="h-3" />;
}
