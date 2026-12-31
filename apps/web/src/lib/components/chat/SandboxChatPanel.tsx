import { useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import { sandboxChatEmptyState, sandboxComposerState } from "@eva/shared";
import { sandboxStartupTail } from "@/lib/components/StreamingActivityDisplay";
import { useRepo } from "@/lib/contexts/RepoContext";
import {
  useOlderTranscript,
  type TranscriptMessage,
} from "@/lib/hooks/useChatTranscript";
import { useHeldQuery } from "@/lib/hooks/useHeldQuery";
import { useStreamingActivity } from "@/lib/hooks/useStreamingActivity";
import { useHeldResult } from "@vvedantb/ui";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { ChatBody, type ChatBodyProps } from "./ChatBody";
import { SandboxBranchChip } from "./SandboxBranchChip";
import {
  sandboxTurnSettings,
  useSandboxChatTranscript,
  type SandboxChatBinding,
} from "./sandboxChatBinding";
import {
  SandboxChatPreInput,
  SandboxChatStatusChips,
} from "./SandboxChatPreInput";
import {
  buildSandboxChatSurface,
  startSandboxHandler,
} from "./sandboxChatSurface";
import { chatWakeSurface, sandboxChatKeys } from "./sandboxChatTurn";
import type { BubbleChat } from "./chatBodyUtils";
import { SubagentThreadLayer } from "./SubagentThreadLayer";
import { OwnerContextUsage } from "@/lib/components/context-usage";
import { ViewPrsChip } from "./ViewPrsChip";
import { RecapChatChip } from "./RecapChatChip";
import { MergePrChip } from "./MergePrChip";
import { ResolveConflictsChip } from "./ResolveConflictsChip";
import type { ReactNode } from "react";
import { ThreadTurnStatus } from "@/lib/components/chat/replies/ThreadTurnStatus";
import { useChatQueueGate } from "./useChatQueueGate";
import { useChatSend, type ChatTurnSendOptions } from "./useChatSend";
import { useSandboxChatDraft } from "./useSandboxChatDraft";
import { useMessagingChat } from "@eva/shared/experimentalFlags";
import { canStopTurn, sendsInstantly } from "@eva/shared/instantSend";

export interface SandboxChatPanelProps {
  isSandboxActive: boolean;
  isSandboxToggling?: boolean;
  isSandboxStopping?: boolean;
  sandboxStartupActivity?: string;
  onOpenFile?: (path: string) => void;
  onOpenDocument?: (docId: string) => void;
  onSandboxToggle?: (action: "start" | "stop") => void;
  isArchived?: boolean;
  archivedBar?: ReactNode;
  headerLeft?: ReactNode;
  onThreadOpen: (rootId: string) => void;
}

export interface SandboxChatState {
  isExecuting: boolean;
  messages: TranscriptMessage[] | undefined;
  queuedCount: number;
  handleSend: (
    content: string,
    attachmentStorageIds?: Id<"_storage">[],
    options?: ChatTurnSendOptions,
  ) => Promise<void>;
}

interface SandboxChatSlots {
  frame?: (chat: ReactNode, state: SandboxChatState) => ReactNode;
  beforeBanner?: (state: SandboxChatState) => ReactNode;
  statusChips?: (state: SandboxChatState) => ReactNode;
  transcriptTail?: (state: SandboxChatState) => ReactNode;
  onForkTranscript?: ChatBodyProps["onForkTranscript"];
}

const OWNER_TITLE: Record<SandboxChatBinding["ownerLabel"], string> = {
  session: "Session",
  task: "Task",
  project: "Project",
};

export function SandboxChatPanel({
  binding,
  isSandboxActive,
  isSandboxToggling = false,
  isSandboxStopping = false,
  sandboxStartupActivity,
  onOpenFile,
  onOpenDocument,
  onSandboxToggle,
  isArchived = false,
  archivedBar,
  headerLeft,
  bubbleChat,
  onThreadOpen,
  emptyState,
  placeholder,
  frame,
  beforeBanner,
  statusChips,
  transcriptTail,
  onForkTranscript,
}: SandboxChatPanelProps &
  SandboxChatSlots & {
    binding: SandboxChatBinding;
    bubbleChat?: BubbleChat;
    emptyState?: ReactNode;
    placeholder?: string;
  }) {
  const { repo, basePath } = useRepo();
  const messagingChat = useMessagingChat();
  const { entity, doc, model, ownerLabel, active } = binding;
  const { parentId, streamingEntityId, draftTarget } = sandboxChatKeys(entity);
  const liveParentId = active ? parentId : undefined;
  const { messages, isExecuting } = useSandboxChatTranscript(binding);
  const history = useOlderTranscript({
    parentId: liveParentId ?? "skip",
    live: messages,
    active,
  });
  const queuedMessages = useHeldQuery(
    api.queuedMessages.listByParent,
    liveParentId ? { parentId: liveParentId } : "skip",
  );
  const liveStreamId =
    active && streamingEntityId ? streamingEntityId : undefined;
  const chatStreaming = useHeldResult(
    useStreamingActivity(liveStreamId),
    liveStreamId ?? null,
  );
  const threadTurn = useHeldQuery(
    api.messages.openThreadTurn,
    liveParentId ? { parentId: liveParentId } : "skip",
  );
  const streaming = threadTurn ? undefined : chatStreaming;
  const blockingQuestion = useHeldQuery(
    api.pendingQuestions.getActive,
    liveParentId ? { entityId: liveParentId } : "skip",
  );
  const answerPendingQuestion = useMutation(api.pendingQuestions.answer);
  const pinnedQuestion = useHeldQuery(
    api.pendingQuestions.getPinned,
    liveParentId ? { entityId: liveParentId } : "skip",
  );
  const closePinnedQuestion = useMutation(api.pendingQuestions.closePinned);
  const chatDoc = useHeldQuery(
    api.sessionChats.get,
    liveParentId ? { chatId: liveParentId } : "skip",
  );
  const { draftBundle, isDraftLoading } = useSandboxChatDraft(draftTarget);
  const accountId = binding.providerAccountId ?? null;

  const queueGate = useChatQueueGate({
    parentId,
    messages: messages ?? [],
    queuedMessages: queuedMessages ?? [],
    model,
    accountId,
    accounts: binding.accounts,
    resolveAccountId: binding.resolveAccountId,
    isSandboxActive,
    setModel: binding.setModel,
    setAccount: (next) =>
      binding.switchProviderAccount(binding.resolveAccountId(next) ?? null),
  });
  const composer = sandboxComposerState({
    isSandboxActive,
    isSwitchingAccount: binding.isSwitchingAccount,
    isExecuting,
    isUsageLimitHeld: queueGate.isUsageLimitHeld,
  });
  const empty = sandboxChatEmptyState({
    isSandboxActive,
    isSandboxStopping,
    isSandboxToggling,
    activeTitle: `Ask Eva anything about this ${ownerLabel}'s running sandbox.`,
  });

  const { handleSend, handleCancel, hasPendingReviewComments } = useChatSend({
    repoId: repo._id,
    wakeSurface: (authorId) =>
      chatWakeSurface(
        ownerLabel,
        chatDoc,
        history.messages ?? messages,
        authorId,
      ),
    ports: binding.ports,
    settings: sandboxTurnSettings(binding),
    cancel: binding.cancel,
    draftTarget,
    isExecuting,
    queuesSends: composer.queuesSends,
  });

  const handleAnswerBlockingQuestion = async (
    toolUseId: string,
    answers: Record<string, string>,
  ) => {
    if (!parentId) return;
    await catchMutationError(
      answerPendingQuestion({
        entityId: parentId,
        toolUseId,
        answer: JSON.stringify(answers),
      }),
      "Couldn't submit answer",
      "sandbox-pending-answer",
    );
  };

  const handleClosePinnedQuestion = async (askedAt: number) => {
    if (!parentId) return;
    await catchMutationError(
      closePinnedQuestion({ entityId: parentId, askedAt }),
      "Couldn't close the question",
      "sandbox-pinned-question",
    );
  };

  const chatSurface = buildSandboxChatSurface({
    entity,
    repoId: repo._id,
    model,
    isExecuting,
    isReadOnly: isArchived,
    doc,
    canSwitchAccount: !isArchived && binding.providerAccountId !== undefined,
    messages,
    queuedMessages,
    accounts: binding.accounts,
    resolveAccountId: binding.resolveAccountId,
    switchProviderAccount: binding.switchProviderAccount,
    isSandboxActive,
    sendCommand: isArchived
      ? undefined
      : (command) =>
          handleSend(command, undefined, { skipReviewComments: true }),
  });

  const state: SandboxChatState = {
    isExecuting,
    messages,
    queuedCount: queuedMessages?.length ?? 0,
    handleSend,
  };
  const chatMessages = history.messages ?? messages ?? [];
  const isSandboxStarting = isSandboxToggling && !isSandboxStopping;

  const chat = (
    <SubagentThreadLayer
      surface={chatSurface}
      parentTitle={doc?.title ?? OWNER_TITLE[ownerLabel]}
      messages={chatMessages}
      streamingActivity={streaming?.currentActivity}
      sandboxRunning={isSandboxActive}
      onOpenFile={onOpenFile}
    >
      <ChatBody
        repo={{ id: repo._id, basePath }}
        conversationId={parentId ?? `${ownerLabel}-chat`}
        chatParentId={parentId}
        isRouteActive={active}
        messages={chatMessages}
        isLoadingMessages={
          binding.chatPending ||
          (parentId !== undefined && messages === undefined)
        }
        hasOlderHistory={history.hasOlder}
        historyBefore={messages?.[0]?._creationTime}
        onLoadOlderHistory={history.loadOlder}
        onReachHistory={history.reach}
        isReachingHistory={history.isReaching}
        queuedMessages={queuedMessages ?? []}
        queueLabel={queueGate.queueLabel(isExecuting)}
        streamingActivity={streaming?.currentActivity}
        streamingContent={streaming?.currentContent}
        streamingPendingQuestion={streaming?.pendingQuestion}
        blockingQuestion={
          threadTurn ? undefined : (blockingQuestion ?? undefined)
        }
        onAnswerBlockingQuestion={handleAnswerBlockingQuestion}
        pinnedQuestion={pinnedQuestion ?? undefined}
        onClosePinnedQuestion={handleClosePinnedQuestion}
        isExecuting={isExecuting}
        isInputDisabled={composer.isInputDisabled}
        isArchived={isArchived}
        archivedBar={archivedBar}
        placeholder={
          composer.isInputDisabled
            ? composer.placeholder
            : (placeholder ?? composer.placeholder)
        }
        emptyStateTitle={empty.title}
        emptyStateDescription={empty.description}
        emptyState={emptyState}
        disabledReason={composer.disabledReason}
        onStartSandbox={startSandboxHandler(
          isSandboxActive,
          isSandboxToggling,
          isArchived ? undefined : onSandboxToggle,
        )}
        modelPicker={{
          model,
          pending: binding.modelPending,
          setModel: queueGate.setModel,
          modelOptions: binding.modelOptions,
          accounts: binding.accounts,
          accountId,
          onAccountChange: queueGate.setAccount,
          displayTraits: binding.displayTraits,
          onTraitsChange: binding.onTraitsChange,
        }}
        onSend={handleSend}
        onCancel={handleCancel}
        sendsInstantly={sendsInstantly(ownerLabel, messagingChat)}
        canStop={canStopTurn(ownerLabel)}
        onForkTranscript={onForkTranscript}
        preInputContent={
          <>
            {threadTurn ? (
              <ThreadTurnStatus
                preview={threadTurn.preview}
                hasQuestion={threadTurn.hasQuestion}
                onOpen={() => onThreadOpen(threadTurn.rootId)}
              />
            ) : null}
            <SandboxChatPreInput
              surface={chatSurface}
              beforeBanner={beforeBanner?.(state)}
              onRetrySandbox={
                isArchived || !onSandboxToggle
                  ? undefined
                  : () => onSandboxToggle("start")
              }
            />
          </>
        }
        composerChips={
          <SandboxChatStatusChips surface={chatSurface}>
            {binding.prOwner.kind === "project" ? null : (
              <ViewPrsChip owner={binding.prOwner} />
            )}
            {binding.prOwner.kind === "session" ? (
              <ResolveConflictsChip
                key={binding.prOwner.sessionId}
                sessionId={binding.prOwner.sessionId}
              />
            ) : null}
            {isExecuting ? null : <MergePrChip owner={binding.prOwner} />}
            {parentId && messages && messages.length > 0 ? (
              <RecapChatChip parentId={parentId} />
            ) : null}
            {statusChips?.(state)}
          </SandboxChatStatusChips>
        }
        usageMeter={
          <OwnerContextUsage
            repoId={repo._id}
            owner={binding.prOwner}
            chatId={entity?.chatId}
          />
        }
        underCardLeading={
          <SandboxBranchChip
            branch={doc?.sandboxBranch}
            isSandboxActive={isSandboxActive}
            intendedBranch={binding.intendedBranch}
          />
        }
        draft={draftBundle}
        isDraftLoading={isDraftLoading || binding.chatPending}
        onOpenFile={onOpenFile}
        hasPendingContext={hasPendingReviewComments}
        onOpenDocument={onOpenDocument}
        bubbleChat={bubbleChat}
        onOpenThread={onThreadOpen}
        asksChatId={entity?.chatId}
        transcriptTail={
          transcriptTail?.(state) ??
          sandboxStartupTail(
            sandboxStartupActivity,
            isSandboxStarting && !isSandboxActive && !isExecuting,
          )
        }
      />
    </SubagentThreadLayer>
  );

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col">
      {frame ? (
        frame(chat, state)
      ) : (
        <>
          {headerLeft}
          {chat}
        </>
      )}
      {queueGate.switchDialog}
    </div>
  );
}
