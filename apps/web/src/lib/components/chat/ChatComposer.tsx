import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import {
  cn,
  PromptInputProvider,
  toast,
  usePromptInputController,
} from "@vvedantb/ui";
import type {
  ModelAccount,
  ModelOption,
  PromptInputMessage,
} from "@vvedantb/ui";
import {
  describeFailedAttachments,
  fileFromPart,
  useUploadChatAttachments,
} from "@/lib/components/chat/imageAttachments";
import { ChatDraftSync } from "@/lib/components/chat/ChatDraftSync";
import { LocalChatDraftSync } from "@/lib/components/chat/LocalChatDraftSync";
import type { ChatDraftSeed } from "@/lib/components/chat/useChatDraftSeed";
import { ChatTypeToFocus } from "@/lib/components/chat/ChatTypeToFocus";
import { PromptInputTypingBridge } from "@/lib/components/chat/PromptInputTypingBridge";
import type { TypingPresence } from "@/lib/hooks/useTypingPresence";
import {
  ComposerInputChrome,
  type ComposerInputWriter,
} from "@/lib/components/chat/_components/ComposerInputChrome";
import {
  IDLE_COMPOSER,
  mayRestoreDraft,
  nextComposerPhase,
  type ComposerEvent,
  type ComposerPhase,
} from "@/lib/components/chat/composerPhase";
import {
  ComposerDock,
  ComposerStash,
} from "@/lib/components/chat/_components/ComposerStash";
import { SkillSuggestionChips } from "@/lib/components/chat/_components/SkillSuggestionChips";
import { useSkillSuggestions } from "@/lib/components/chat/_components/useSkillSuggestions";
import { DraftReadinessBanner } from "@/lib/components/draft-readiness/DraftReadinessBanner";
import { useDraftReadiness } from "@/lib/components/draft-readiness/useDraftReadiness";
import { shouldNudge } from "@/lib/components/draft-readiness/readinessHints";
import { ModelSelectWithTraits } from "@/lib/components/ModelSelectWithTraits";
import { usePeopleMentionItems } from "@/lib/hooks/usePeopleMentionItems";
import { useDataMentionItems } from "@/lib/hooks/useDataMentionItems";
import { mergeMentionItems } from "@/lib/components/mentions";
import { queuedMessagePreview } from "@eva/shared";
import { useRef, useState, type ReactNode } from "react";
import {
  getAIModelProvider,
  type AIModel,
  type Id,
  type ReasoningLevel,
  type StoredModelTraits,
} from "@eva/backend";
import { MessageMentionText } from "@/lib/components/chat/MessageMentionText";
import { type MentionTextareaHandle } from "@/lib/components/chat/MentionTextarea";
import { useSkillSlashItems } from "@/lib/hooks/useSkillSlashItems";
import { QueuedMessagesPanel } from "@/lib/components/QueuedMessagesPanel";
import {
  composerTaskStepsFromActivity,
  ComposerTasksPanel,
} from "@/lib/components/chat/_components/ComposerTasksPanel";
import type {
  ChatBodyQueuedMessage,
  ChatHeldFollowUp,
  ChatRepo,
} from "@/lib/components/chat/chatBodyUtils";
import type { ComposerPredictionTarget } from "@/lib/hooks/useComposerPrediction";
import { useQueuedMessageMutations } from "@eva/shared/queuedMessageMutations";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { PendingSketchDrain } from "@/lib/components/chat/_components/PendingSketchDrain";

/** localStorage-backed draft seed (no Convex row — new session, Manager Ave). */
export type LocalChatDraft = {
  initialDisplay: string;
  mentionMap: Map<string, string>;
  skillMap: Map<string, string>;
  onSave: (tokenized: string) => void;
};

/**
 * Everything the model picker needs. Absent (Manager Ave runs on a fixed
 * model): the picker is not rendered at all.
 */
export interface ChatModelPicker {
  model: AIModel;
  pending?: boolean;
  setModel: (model: AIModel) => void;
  modelOptions: ReadonlyArray<ModelOption<AIModel>>;
  accounts?: ReadonlyArray<ModelAccount>;
  accountId?: string | null;
  onAccountChange?: (accountId: string | null) => void;
  displayTraits: {
    effortLevel: ReasoningLevel | undefined;
    thinkingEnabled: boolean;
    use1mContext: boolean;
    fastMode: boolean;
  };
  onTraitsChange: (partial: Partial<StoredModelTraits>) => void;
}

interface ChatComposerProps {
  repo?: ChatRepo;
  mentionEva?: boolean;
  queuedMessages: ChatBodyQueuedMessage[];
  queueLabel?: string;
  heldFollowUps?: ChatHeldFollowUp[];
  messageHistory: string[];
  isExecuting: boolean;
  isInputDisabled: boolean;
  disabledReason?: string;
  onStartSandbox?: () => void;
  placeholder: string;
  modelPicker?: ChatModelPicker;
  onSend: (
    content: string,
    attachmentStorageIds?: Id<"_storage">[],
  ) => Promise<void>;
  onCancel: () => Promise<void>;
  sendsInstantly?: boolean;
  preInputContent?: React.ReactNode;
  statusChips?: React.ReactNode;
  streamingActivity?: string;
  streamingTurnId?: string;
  usageMeter?: React.ReactNode;
  underCardLeading?: React.ReactNode;
  draft?: ChatDraftSeed;
  localDraft?: LocalChatDraft;
  isDraftLoading?: boolean;
  hasPendingContext?: boolean;
  allowEmptySubmit?: boolean;
  predictionTarget?: ComposerPredictionTarget;
  typing?: Pick<TypingPresence, "onActivity" | "stopTyping">;
}

export function ChatComposer({
  repo,
  mentionEva,
  queuedMessages,
  queueLabel,
  heldFollowUps = [],
  messageHistory,
  isExecuting,
  isInputDisabled,
  disabledReason,
  onStartSandbox,
  placeholder,
  modelPicker,
  onSend,
  onCancel,
  sendsInstantly = false,
  preInputContent,
  statusChips,
  streamingActivity,
  streamingTurnId,
  usageMeter,
  underCardLeading,
  draft,
  localDraft,
  isDraftLoading,
  hasPendingContext = false,
  allowEmptySubmit = false,
  predictionTarget,
  typing,
}: ChatComposerProps) {
  const simpleModelPicker = useSimpleViewPart("modelPicker");
  const visibleModelPicker = simpleModelPicker ? undefined : modelPicker;
  const hideUsageDetails = useSimpleViewPart("usageDetails");
  const visibleUsageMeter = hideUsageDetails ? undefined : usageMeter;
  const skillItems = useSkillSlashItems(
    repo?.id,
    modelPicker ? getAIModelProvider(modelPicker.model) : undefined,
  );
  const suggestions = useSkillSuggestions(skillItems);
  const dataMentions = useDataMentionItems(repo?.id);
  const peopleMentions = usePeopleMentionItems(repo?.id);
  const { items: plusDataItems } = mergeMentionItems(
    peopleMentions,
    dataMentions,
  );
  const mentionRef = useRef<MentionTextareaHandle>(null);
  const uploadChatAttachments = useUploadChatAttachments();
  const readiness = useDraftReadiness();
  const judgesDraft = messageHistory.length === 0;
  const {
    updateQueuedMessage,
    deleteQueuedMessage,
    reorderQueuedMessages,
    steerQueuedMessage,
  } = useQueuedMessageMutations(queuedMessages[0]?.parentId);
  const seed = draft ?? localDraft;

  const phaseRef = useRef<ComposerPhase>(IDLE_COMPOSER);
  const [phase, setPhase] = useState<ComposerPhase>(IDLE_COMPOSER);
  // The ref answers a second submit in the same tick; the state paints.
  const dispatch = (event: ComposerEvent) => {
    const next = nextComposerPhase(phaseRef.current, event);
    if (next !== phaseRef.current) {
      phaseRef.current = next;
      setPhase(next);
    }
    return next;
  };

  const restoreDraft = async (
    text: string,
    files: PromptInputMessage["files"],
    input: ComposerInputWriter,
  ) => {
    input.setInput(text);
    if (files.length === 0) return;
    input.addFiles(await Promise.all(files.map(fileFromPart)));
  };

  const runSubmit = async (
    attempt: number,
    content: string,
    text: string,
    files: PromptInputMessage["files"],
    input: ComposerInputWriter,
  ) => {
    try {
      let uploaded: Id<"_storage">[] = [];
      if (files.length > 0) {
        const uploads = await uploadChatAttachments(files);
        if (uploads.failed.length > 0) {
          toast.error(
            `Couldn't upload ${describeFailedAttachments(uploads.failed)}`,
            {
              id: "composer-attachments",
              description: "Remove them or try again.",
            },
          );
          throw new Error("Chat attachments failed to upload");
        }
        uploaded = uploads.ids;
        dispatch({ type: "uploaded", attempt });
      }
      readiness.reset();
      await onSend(content, uploaded.length > 0 ? uploaded : undefined);
    } catch {
      if (mayRestoreDraft(phaseRef.current, attempt)) {
        await restoreDraft(text, files, input);
      }
    } finally {
      dispatch({ type: "settled", attempt });
    }
  };

  // Returns at once so PromptInput clears now, not after the send: text typed
  // while the message uploads or sends stays. A rejection keeps the input.
  const handlePromptSubmit = (
    { text, files }: PromptInputMessage,
    input: ComposerInputWriter,
  ) => {
    const visible = text.trim();
    if (
      !visible &&
      files.length === 0 &&
      !hasPendingContext &&
      !allowEmptySubmit
    ) {
      return;
    }
    if (isInputDisabled || phaseRef.current.kind !== "idle") {
      return Promise.reject(new Error("Composer is busy"));
    }
    const { attempt } = dispatch({
      type: "submit",
      hasFiles: files.length > 0,
    });
    const content = mentionRef.current?.tokenize(visible) ?? visible;
    void runSubmit(attempt, content, text, files, input);
  };

  const queuedMessageItems = queuedMessages.map((message) => ({
    id: message._id,
    content: message.displayContent ?? message.content,
    model: message.model,
    reasoningLevel: message.reasoningLevel,
    userId: message.userId,
    steering: message.steer !== undefined,
  }));

  const mutedBar = (stashButton: ReactNode) =>
    !underCardLeading && !stashButton && !visibleModelPicker && !visibleUsageMeter ? null : (
      <div className="mx-auto flex w-[calc(100%-1.5rem)] md:w-[calc(100%-2rem)] items-center gap-0.5 rounded-b-surface bg-surface-secondary/70 px-2 py-0.5">
        {underCardLeading ? (
          <div className="min-w-0 max-sm:flex-1 max-sm:basis-0">
            {underCardLeading}
          </div>
        ) : null}
        {stashButton}
        <div className="ml-auto flex min-h-8 min-w-0 items-center gap-0.5">
          {visibleUsageMeter ? (
            <div className="shrink-0">{visibleUsageMeter}</div>
          ) : null}
          {visibleModelPicker ? (
            <div
              className={cn(
                "min-w-0 max-sm:shrink sm:shrink-0",
                visibleModelPicker.pending && "invisible",
              )}
            >
              <ModelSelectWithTraits
                value={visibleModelPicker.model}
                options={visibleModelPicker.modelOptions}
                onValueChange={visibleModelPicker.setModel}
                accounts={visibleModelPicker.accounts}
                accountId={visibleModelPicker.accountId}
                onAccountChange={visibleModelPicker.onAccountChange}
                traits={visibleModelPicker.displayTraits}
                onTraitsChange={visibleModelPicker.onTraitsChange}
                className="h-7 w-auto max-w-full justify-start border-0 bg-transparent px-2 text-xs font-normal text-muted-foreground shadow-none hover:bg-surface-secondary hover:text-foreground max-sm:[&>span.whitespace-nowrap]:sr-only"
              />
            </div>
          ) : null}
        </div>
      </div>
    );

  const renderQueuedContent = (content: string) => (
    <MessageMentionText
      as="span"
      text={queuedMessagePreview(content)}
      repo={repo}
      className="text-xs leading-4 text-foreground/90"
    />
  );

  const dockPanels = (
    <>
      <ComposerTasksPanel
        steps={composerTaskStepsFromActivity(streamingActivity)}
        turnId={streamingTurnId}
      />
      <QueuedMessagesPanel
        items={queuedMessageItems}
        {...(queueLabel !== undefined ? { label: queueLabel } : {})}
        renderContent={renderQueuedContent}
        onEdit={async (id, content) => {
          await catchMutationError(
            updateQueuedMessage({ id, content }),
            "Couldn't save the queued message",
            "queued-message-edit",
          );
        }}
        onDelete={async (id) => {
          await catchMutationError(
            deleteQueuedMessage({ id }),
            "Couldn't delete the queued message",
            "queued-message-delete",
          );
        }}
        onReorder={async (orderedIds) => {
          const parentId = queuedMessages[0]?.parentId;
          if (!parentId) return;
          await reorderQueuedMessages({ parentId, orderedIds });
        }}
        onSteer={async (id) => {
          await steerQueuedMessage({ id });
        }}
      />
      <QueuedMessagesPanel
        items={heldFollowUps}
        renderContent={renderQueuedContent}
      />
      {judgesDraft && <ComposerReadinessBanner readiness={readiness} />}
    </>
  );

  const inputChrome = (
    <ComposerInputChrome
      repo={repo}
      mentionEva={mentionEva}
      mentionRef={mentionRef}
      skillItems={skillItems}
      plusDataItems={plusDataItems}
      placeholder={isExecuting ? "Add a follow-up..." : placeholder}
      isExecuting={isExecuting}
      isInputDisabled={isInputDisabled}
      phase={phase}
      disabledReason={disabledReason}
      onStartSandbox={onStartSandbox}
      hasPendingContext={hasPendingContext}
      onPromptSubmit={handlePromptSubmit}
      onCancel={onCancel}
      sendsInstantly={sendsInstantly}
      seedMentionMap={seed?.mentionMap}
      seedSkillMap={seed?.skillMap}
      messageHistory={messageHistory}
      allowEmptySubmit={allowEmptySubmit}
      predictionTarget={predictionTarget}
      warnFor={(text) => judgesDraft && shouldNudge(readiness.resultFor(text))}
      onDraftChange={(text) => {
        dispatch({ type: "edit" });
        suggestions.noteDraft(text);
        if (judgesDraft) readiness.noteChange(text);
      }}
    />
  );

  return (
    <div className="relative p-3 md:px-4 md:pt-4 md:pb-2 max-w-3xl mx-auto w-full">
      {preInputContent}
      <div className="pointer-events-none absolute inset-x-6 bottom-[calc(100%-0.75rem)] z-10 flex flex-wrap items-center gap-x-1.5 md:inset-x-7 md:bottom-[calc(100%-1rem)] [&>*]:pointer-events-auto">
        {statusChips}
        <SkillSuggestionChips
          chips={suggestions.chips}
          onPick={(item) => {
            mentionRef.current?.insertSkill(item);
            suggestions.dismiss(item.id);
          }}
        />
      </div>
      {isDraftLoading ? (
        <>
          <div
            aria-busy="true"
            aria-label="Loading draft..."
            className="pointer-events-none rounded-full bg-background opacity-50 min-h-12"
          />
          {mutedBar(null)}
        </>
      ) : (
        <PromptInputProvider initialInput={seed?.initialDisplay}>
          {typing ? (
            <PromptInputTypingBridge
              onActivity={typing.onActivity}
              onIdle={typing.stopTyping}
            />
          ) : null}
          <ChatTypeToFocus mentionRef={mentionRef} />
          <PendingSketchDrain />
          {draft && (
            <ChatDraftSync
              target={draft.target}
              mentionRef={mentionRef}
              initialDisplay={draft.initialDisplay}
            />
          )}
          {!draft && localDraft && (
            <LocalChatDraftSync
              mentionRef={mentionRef}
              initialDisplay={localDraft.initialDisplay}
              onSave={localDraft.onSave}
            />
          )}
          {repo ? (
            <ComposerStash
              repoId={repo.id}
              mentionRef={mentionRef}
              panels={dockPanels}
              bar={mutedBar}
            >
              {inputChrome}
            </ComposerStash>
          ) : (
            <ComposerDock panels={dockPanels} bar={mutedBar(null)}>
              {inputChrome}
            </ComposerDock>
          )}
        </PromptInputProvider>
      )}
    </div>
  );
}

function ComposerReadinessBanner({
  readiness,
}: {
  readiness: ReturnType<typeof useDraftReadiness>;
}) {
  const { textInput } = usePromptInputController();
  return (
    <DraftReadinessBanner
      result={readiness.resultFor(textInput.value)}
      onDismiss={readiness.dismiss}
      className="rounded-b-none rounded-t-surface"
    />
  );
}
