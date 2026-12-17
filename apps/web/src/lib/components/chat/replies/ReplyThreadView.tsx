import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import {
  IconChevronDown,
  IconChevronUp,
  IconMessages,
  IconX,
} from "@tabler/icons-react";
import {
  Button,
  ConversationEmptyState,
  PromptInputProvider,
  toast,
  useDocumentVisible,
} from "@vvedantb/ui";
import { api, type AIModel, type Id } from "@eva/backend";
import {
  chatStreamingEntityId,
  EVA_MENTION_ITEM,
  findStreamingTargetMessage,
  isOtherUserChatMessage,
  threadAnswerContent,
  threadPendingQuestion,
  hasMultiplePeople,
} from "@eva/shared";
import {
  parsePendingQuestion,
  type ParsedQuestion,
} from "@eva/shared/pendingQuestion";
import {
  findNewMessageIds,
  useThreadReadState,
} from "@eva/shared/chatReadState";
import { ChatMessage } from "@/lib/components/chat/ChatMessage";
import { ChatQuestionDock } from "@/lib/components/chat/ChatQuestionDock";
import { ChatNewDivider } from "@/lib/components/chat/_components/ChatNewDivider";
import { ThreadFollowButton } from "@/lib/components/chat/replies/ThreadFollowButton";
import type {
  ChatParentId,
  ChatRepo,
} from "@/lib/components/chat/chatBodyUtils";
import {
  CommentMentionInput,
  type CommentMentionInputHandle,
} from "@/lib/components/tasks/_components/CommentMentionInput";
import { CommentSendButton } from "@/lib/components/tasks/_components/CommentSendButton";
import { useCommentFiles } from "@/lib/components/attachments/useCommentFiles";
import { ComposerPlusMenu } from "@/lib/components/chat/_components/ComposerPlusMenu";
import {
  ChatAttachmentPreview,
  describeFailedAttachments,
  useUploadChatAttachments,
} from "@/lib/components/chat/imageAttachments";

/**
 * A reply thread in the side panel beside a sandbox chat, Slack style:
 * the message on top, its replies below in the chat's own bubbles, and a
 * composer pinned at the bottom. ↑ and ↓ step to the previous and next thread
 * in the chat; ✕ or Escape closes.
 */
export function ReplyThreadView({
  rootId,
  chatParentId,
  repo,
  model,
  isOpen,
  onOpen,
  onClose,
}: {
  rootId: string;
  chatParentId: ChatParentId;
  repo: ChatRepo;
  model: AIModel;
  isOpen: boolean;
  onOpen: (rootId: string) => void;
  onClose: () => void;
}) {
  const thread = useQuery(api.messages.listReplies, { rootId });
  const streaming = useQuery(api.streaming.get, {
    entityId: chatStreamingEntityId(chatParentId),
  });
  const streamingTargetId = thread
    ? findStreamingTargetMessage(thread.replies)?._id
    : undefined;
  const threadTurn = useQuery(api.messages.openThreadTurn, {
    parentId: chatParentId,
  });
  const isTurnThread = threadTurn?.rootId === rootId;
  const blocking = useQuery(
    api.pendingQuestions.getActive,
    isTurnThread ? { entityId: chatParentId } : "skip",
  );
  const savedQuestionRaw = thread
    ? threadPendingQuestion({
        isTurnThread,
        streamingQuestion: streaming?.pendingQuestion,
        replies: thread.replies,
      })
    : undefined;
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);
  const currentUserId = useQuery(api.auth.me);
  const visible = useDocumentVisible();
  const { state: readState, newSinceAt } = useThreadReadState({
    rootId,
    active: isOpen && visible,
  });
  const firstNewId = thread
    ? findNewMessageIds(thread.replies, newSinceAt, currentUserId ?? undefined)[0]
    : undefined;
  const roots = useQuery(api.messages.listThreadRoots, {
    parentId: chatParentId,
  });
  const index = roots ? roots.findIndex((id) => id === rootId) : -1;
  const previousRootId = index > 0 && roots ? roots[index - 1] : undefined;
  const nextRootId =
    index !== -1 && roots ? roots[index + 1] : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-2 px-3">
        <IconMessages className="size-4 text-muted-foreground" />
        <span className="flex-1 text-sm font-medium">Replies</span>
        <ThreadFollowButton rootId={rootId} state={readState} />
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="Previous thread"
          disabled={previousRootId === undefined}
          onClick={() => {
            if (previousRootId) onOpen(previousRootId);
          }}
        >
          <IconChevronUp className="size-4" />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="Next thread"
          disabled={nextRootId === undefined}
          onClick={() => {
            if (nextRootId) onOpen(nextRootId);
          }}
        >
          <IconChevronDown className="size-4" />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="Close thread"
          onClick={onClose}
        >
          <IconX className="size-4" />
        </Button>
      </div>
      {thread === null ? (
        <ConversationEmptyState
          icon={<IconMessages className="size-10 text-muted-foreground/60" />}
          title="This message is gone."
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="flex flex-col gap-3 p-3 pt-6">
            {thread
              ? [thread.root, ...thread.replies].map((message, index) => (
                  <div
                    key={message._id}
                    className={index === 0 ? "pb-2" : undefined}
                  >
                    {message._id === firstNewId ? (
                      <div className="pb-3">
                        <ChatNewDivider />
                      </div>
                    ) : null}
                    <ChatMessage
                      message={message}
                      animateIn={false}
                      repo={repo}
                      isOtherUser={isOtherUserChatMessage(
                        message,
                        currentUserId ?? undefined,
                      )}
                      bubbleChat="coordinator"
                      showEvaSender={hasMultiplePeople([
                        thread.root,
                        ...thread.replies,
                      ])}
                      streamingActivity={
                        message._id === streamingTargetId
                          ? streaming?.currentActivity
                          : undefined
                      }
                      streamingContent={
                        message._id === streamingTargetId
                          ? streaming?.currentContent
                          : undefined
                      }
                    />
                  </div>
                ))
              : null}
          </div>
        </div>
      )}
      <ThreadDock
        key={rootId}
        rootId={rootId}
        chatParentId={chatParentId}
        model={model}
        blocking={blocking ?? null}
        savedQuestionRaw={savedQuestionRaw}
      />
    </div>
  );
}

function ThreadDock({
  rootId,
  chatParentId,
  model,
  blocking,
  savedQuestionRaw,
}: {
  rootId: string;
  chatParentId: ChatParentId;
  model: AIModel;
  blocking: { toolUseId: string; payload: string } | null;
  savedQuestionRaw: string | undefined;
}) {
  const [answeredKey, setAnsweredKey] = useState<string | null>(null);
  const [isAnswering, setIsAnswering] = useState(false);
  const addReply = useMutation(api.sessionWorkflow.addReply);
  const answerBlocking = useMutation(api.pendingQuestions.answer);
  const blockingQuestions = blocking
    ? parsePendingQuestion(blocking.payload)
    : null;
  const savedQuestions =
    savedQuestionRaw !== undefined && savedQuestionRaw !== answeredKey
      ? parsePendingQuestion(savedQuestionRaw)
      : null;
  const questions: ParsedQuestion[] | null = blockingQuestions ?? savedQuestions;

  const answerAsReply = async (answer: string) => {
    if (savedQuestionRaw !== undefined) setAnsweredKey(savedQuestionRaw);
    setIsAnswering(true);
    try {
      await addReply({ rootId, content: threadAnswerContent(answer), model });
    } catch (error) {
      setAnsweredKey(null);
      setIsAnswering(false);
      throw error;
    }
    setIsAnswering(false);
  };

  const answerStructured = async (answers: Record<string, string>) => {
    if (!blocking) return;
    setIsAnswering(true);
    try {
      await answerBlocking({
        entityId: chatParentId,
        toolUseId: blocking.toolUseId,
        answer: JSON.stringify(answers),
      });
    } catch (error) {
      setIsAnswering(false);
      throw error;
    }
    setIsAnswering(false);
  };

  if (questions) {
    return (
      <ChatQuestionDock
        questions={questions}
        onAnswer={answerAsReply}
        {...(blockingQuestions ? { onAnswerStructured: answerStructured } : {})}
        isLoading={isAnswering}
      />
    );
  }
  return (
    <div className="shrink-0 p-3 pt-0">
      <ReplyComposer
        onSend={(content, attachmentStorageIds) =>
          addReply({ rootId, content, model, attachmentStorageIds })
        }
      />
    </div>
  );
}

/**
 * A thread's reply box: teammates and `@Eva` in the mention picker, and
 * files (pasted images, dropped files, or the chat composer's "+" menu) under
 * the chat's attachment rules. `onSend` stores the tokenized reply with its
 * uploaded files (the chat's `addReply`, or a preview comment's
 * `previewComments.reply`).
 */
export function ReplyComposer(props: ReplyComposerProps) {
  return (
    <PromptInputProvider>
      <ReplyComposerBody {...props} />
    </PromptInputProvider>
  );
}

interface ReplyComposerProps {
  onSend: (
    content: string,
    attachmentStorageIds: Id<"_storage">[],
  ) => Promise<unknown>;
  placeholder?: string;
}

function ReplyComposerBody({
  onSend,
  placeholder = "Reply…",
}: ReplyComposerProps) {
  const mentionRef = useRef<CommentMentionInputHandle>(null);
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<"editing" | "sending">("editing");
  const files = useCommentFiles(phase === "sending");
  const uploadFiles = useUploadChatAttachments();
  const canSend =
    phase === "editing" && (text.trim().length > 0 || files.files.length > 0);

  const handleSubmit = async () => {
    if (!canSend) return;
    const trimmed = text.trim();
    const mention = mentionRef.current;
    const content = mention ? mention.tokenize(trimmed) : trimmed;
    setPhase("sending");
    try {
      const uploads = await uploadFiles(files.files);
      if (uploads.failed.length > 0) {
        toast.error(
          `Could not upload ${describeFailedAttachments(uploads.failed)}. Your reply has been kept.`,
        );
        setPhase("editing");
        return;
      }
      await onSend(content, uploads.ids);
      if (mention) mention.reset();
      setText("");
      files.clear();
      if (mention) mention.focus();
    } catch (err) {
      console.error("Failed to post reply:", err);
      toast.error("Could not post the reply. Your text has been kept.");
    }
    setPhase("editing");
  };

  return (
    <div
      className="rounded-surface bg-card px-3 py-2"
      {...files.dropProps}
      {...files.pasteProps}
    >
      <ChatAttachmentPreview className="mb-2" />
      <div className="flex items-end gap-2">
        <div className="mb-0.5 shrink-0">
          <ComposerPlusMenu compact onAttachFiles={files.add} />
        </div>
        <CommentMentionInput
          ref={mentionRef}
          value={text}
          onValueChange={setText}
          onEnterSubmit={handleSubmit}
          placeholder={placeholder}
          extraPeopleItems={[EVA_MENTION_ITEM]}
          className="min-h-8 max-h-36 min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-1.5 shadow-none focus-visible:ring-0"
        />
        <CommentSendButton
          className="mb-0.5 shrink-0"
          disabled={!canSend}
          isSubmitting={phase === "sending"}
          onClick={handleSubmit}
          ariaLabel="Send reply"
        />
      </div>
    </div>
  );
}
