import { chatCompletionContext } from "@eva/shared/inlineSuggestion";
import {
  cn,
  BorderBeam,
  Button,
  CrossfadeIconSlot,
  InputGroupAddon,
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTools,
  SendQueueIcon,
  Spinner,
  toast,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  tokenTransition,
  springTransition,
  usePromptInputController,
} from "@vvedantb/ui";
import type { PromptInputMessage } from "@vvedantb/ui";
import { AnimatePresence, LayoutGroup, m } from "motion/react";
import { ComposerSpeechButton } from "@/lib/components/chat/_components/ComposerSpeechButton";
import {
  MAX_CHAT_ATTACHMENTS,
  MAX_CHAT_ATTACHMENT_BYTES,
  chatAttachmentErrorMessage,
  ChatAttachmentPreview,
} from "@/lib/components/chat/imageAttachments";
import { ComposerPlusMenu } from "@/lib/components/chat/_components/ComposerPlusMenu";
import {
  MentionTextarea,
  type MentionTextareaHandle,
} from "@/lib/components/chat/MentionTextarea";
import { IconPlayerStop } from "@tabler/icons-react";
import { composerBeamActive } from "@eva/shared/instantSend";
import { useId, type RefObject } from "react";
import type { Id } from "@eva/backend";
import type { ChatRepo } from "@/lib/components/chat/chatBodyUtils";
import { type SlashItem } from "@/lib/components/mentions";
import { useComposerCompact } from "@/lib/components/chat/_components/useComposerCompact";
import { isComposerVisible } from "@/lib/components/chat/_components/composerVisibility";
import type { ComposerPredictionTarget } from "@/lib/hooks/useComposerPrediction";
import type { ComposerPhase } from "@/lib/components/chat/composerPhase";
import { useShortcut } from "@/lib/hotkeys/useShortcut";
import { ShortcutKbd } from "@/lib/components/ui/Kbd";
import { usePendingPullRequests } from "@/lib/contexts/PendingPullRequestsContext";
import {
  PULL_REQUEST_DRAG_MIME,
  decodePullRequestDragPayload,
} from "@/lib/components/chat/pullRequestContext";

const COMPACT_EDITOR =
  "flex min-h-9 max-h-9 min-w-0 w-auto flex-1 items-center self-center overflow-hidden whitespace-pre! rounded-none px-1 py-2 text-left leading-5 scrollbar-none transition-[min-height,padding] duration-[var(--motion-base)] focus-visible:outline-hidden";
const EXPANDED_EDITOR =
  "min-h-16 max-h-50 w-full self-stretch overflow-y-auto rounded-none px-4 pt-3.5 pb-1 text-left transition-[min-height,padding] duration-[var(--motion-base)] focus-visible:outline-hidden";

/** Writes into the composer after a submit cleared it (restore on failure). */
export interface ComposerInputWriter {
  setInput: (value: string) => void;
  addFiles: (files: File[]) => void;
}

interface DataMenuItem {
  id: string;
  label: string;
  badge?: string;
  provider?: SlashItem["provider"];
  kind?: SlashItem["kind"];
  description?: string;
  personUserId?: Id<"users">;
}

export function ComposerInputChrome({
  repo,
  mentionEva,
  mentionRef,
  skillItems,
  plusDataItems,
  placeholder,
  isExecuting,
  isInputDisabled,
  phase,
  disabledReason,
  onStartSandbox,
  hasPendingContext,
  onPromptSubmit,
  onCancel,
  sendsInstantly = false,
  seedMentionMap,
  seedSkillMap,
  messageHistory,
  allowEmptySubmit,
  predictionTarget,
  warnFor,
  onDraftChange,
}: {
  repo?: ChatRepo;
  mentionEva?: boolean;
  mentionRef: RefObject<MentionTextareaHandle | null>;
  skillItems: SlashItem[];
  plusDataItems: DataMenuItem[];
  placeholder: string;
  isExecuting: boolean;
  isInputDisabled: boolean;
  phase: ComposerPhase;
  disabledReason?: string;
  onStartSandbox?: () => void;
  hasPendingContext: boolean;
  onPromptSubmit: (
    message: PromptInputMessage,
    input: ComposerInputWriter,
  ) => void | Promise<void>;
  onCancel: () => Promise<void>;
  sendsInstantly?: boolean;
  seedMentionMap?: Map<string, string>;
  seedSkillMap?: Map<string, string>;
  messageHistory: string[];
  allowEmptySubmit?: boolean;
  predictionTarget?: ComposerPredictionTarget;
  warnFor?: (text: string) => boolean;
  onDraftChange?: (value: string) => void;
}) {
  const { textInput, attachments } = usePromptInputController();
  const warn = warnFor?.(textInput.value) ?? false;
  const pullRequests = usePendingPullRequests();
  const layoutScope = useId();
  const { chromeRef, compact } = useComposerCompact({
    value: textInput.value,
    fileCount: attachments.files.length,
  });

  const isVisibleComposer = () =>
    isComposerVisible(mentionRef.current?.getElement());

  useShortcut("cancelTurn", () => {
    if (!isExecuting || sendsInstantly) return;
    if (!isVisibleComposer()) return;
    void onCancel();
  });

  useShortcut("focusComposer", (event) => {
    if (!isVisibleComposer()) return;
    event.preventDefault();
    mentionRef.current?.focus();
  });

  const handleBlockedSubmit = () => {
    if (!isInputDisabled) return;
    toast.info(disabledReason ?? "You can't send right now", {
      id: "composer-blocked",
      ...(onStartSandbox
        ? { action: { label: "Wake up Eva", onClick: onStartSandbox } }
        : {}),
    });
  };

  const leftTools = (
    <m.div
      layout="position"
      layoutId="composer-left-tools"
      transition={springTransition}
      className="flex items-center gap-1"
    >
      <ComposerPlusMenu
        dataItems={plusDataItems}
        skillItems={skillItems}
        mentionRef={mentionRef}
        compact={compact}
      />
    </m.div>
  );

  const rightTools = (
    <m.div
      layout="position"
      layoutId="composer-right-tools"
      transition={springTransition}
      className="flex min-w-0 items-center gap-0.5"
    >
      {/* A new key per submit stops dictation, so it cannot type the sent
          text back into the cleared input. */}
      <ComposerSpeechButton key={phase.attempt} disabled={isInputDisabled} />
      <AnimatePresence initial={false}>
        {isExecuting && !sendsInstantly ? (
          <m.div
            key="composer-stop"
            className="inline-flex"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={tokenTransition.fast}
          >
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon-sm"
                  type="button"
                  variant="destructive"
                  onClick={onCancel}
                  aria-label="Stop Eva"
                >
                  <IconPlayerStop className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent className="flex items-center gap-2">
                Stop Eva
                <ShortcutKbd id="cancelTurn" />
              </TooltipContent>
            </Tooltip>
          </m.div>
        ) : null}
      </AnimatePresence>
      <ChatBodySubmit
        disabled={isInputDisabled}
        queues={isExecuting && !sendsInstantly}
        phase={phase}
        hasPendingContext={hasPendingContext}
        allowEmptySubmit={allowEmptySubmit}
      />
    </m.div>
  );

  return (
    <LayoutGroup id={layoutScope}>
      <div ref={chromeRef} className="min-w-0 w-full" data-chat-composer="">
        <BorderBeam
          active={composerBeamActive(isExecuting, sendsInstantly)}
          colorVariant="colorful"
          className={compact ? "rounded-full" : "rounded-surface"}
        >
          <PromptInput
            data-mention-popup-anchor=""
            onSubmit={(message) =>
              onPromptSubmit(message, {
                setInput: textInput.setInput,
                addFiles: attachments.add,
              })
            }
            multiple
            maxFiles={MAX_CHAT_ATTACHMENTS}
            maxFileSize={MAX_CHAT_ATTACHMENT_BYTES}
            onError={(err) => toast.error(chatAttachmentErrorMessage(err))}
            dataDrop={
              pullRequests
                ? {
                    type: PULL_REQUEST_DRAG_MIME,
                    onDrop: (payload) => {
                      const pr = decodePullRequestDragPayload(payload);
                      if (pr) pullRequests.add(pr);
                    },
                  }
                : undefined
            }
            inputGroupClassName={cn(
              "[interpolate-size:allow-keywords] transition-[color,box-shadow,border-color,border-radius,height] duration-[var(--motion-base)]",
              compact
                ? "h-12 items-center rounded-full py-1"
                : "h-auto rounded-surface",
              warn && "border-warning! ring-warning/40!",
            )}
          >
            <ChatAttachmentPreview />
            {compact ? (
              <InputGroupAddon
                align="inline-start"
                className="order-first gap-1 py-0 pl-1.5 pr-0 has-[>button]:ml-0"
              >
                {leftTools}
              </InputGroupAddon>
            ) : null}
            <MentionTextarea
              key="composer-editor"
              ref={mentionRef}
              repo={repo}
              mentionEva={mentionEva}
              skillItems={skillItems}
              placeholder={placeholder}
              initialMentionMap={seedMentionMap}
              initialSkillMap={seedSkillMap}
              history={messageHistory}
              enableAttachmentPaste
              onBlockedSubmit={handleBlockedSubmit}
              onDraftChange={onDraftChange}
              predictionTarget={predictionTarget}
              completionContext={chatCompletionContext(repo?.basePath)}
              className={compact ? COMPACT_EDITOR : EXPANDED_EDITOR}
            />
            {compact ? (
              <InputGroupAddon
                align="inline-end"
                className="order-last gap-1 py-0 pr-1.5 pl-1 has-[>button]:mr-0"
              >
                {rightTools}
              </InputGroupAddon>
            ) : (
              <PromptInputFooter className="max-sm:gap-y-2 px-3 pb-3 pt-0">
                <PromptInputTools>{leftTools}</PromptInputTools>
                {rightTools}
              </PromptInputFooter>
            )}
          </PromptInput>
        </BorderBeam>
      </div>
    </LayoutGroup>
  );
}

function ChatBodySubmit({
  disabled,
  queues,
  phase,
  hasPendingContext,
  allowEmptySubmit,
}: {
  disabled: boolean;
  queues: boolean;
  phase: ComposerPhase;
  hasPendingContext: boolean;
  allowEmptySubmit?: boolean;
}) {
  const { textInput, attachments } = usePromptInputController();
  const isUploading = phase.kind === "uploading";
  const isEmpty =
    textInput.value.trim().length === 0 && attachments.files.length === 0;

  return (
    <PromptInputSubmit
      disabled={
        disabled ||
        phase.kind !== "idle" ||
        (isEmpty && !hasPendingContext && !allowEmptySubmit)
      }
      className="size-9"
      title={
        isUploading
          ? "Uploading attachments…"
          : queues
            ? "Queue message"
            : "Send message"
      }
    >
      <CrossfadeIconSlot iconKey={isUploading ? "uploading" : "send"}>
        {isUploading ? <Spinner /> : <SendQueueIcon queued={queues} />}
      </CrossfadeIconSlot>
    </PromptInputSubmit>
  );
}
