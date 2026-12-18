import {
  createContext,
  use,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { PromptInputProvider, toast } from "@vvedantb/ui";
import type { Id } from "@eva/backend";
import { EVA_MENTION_ITEM } from "@eva/shared";
import type { MentionEditorHandle } from "@/lib/components/mentions";
import {
  PeopleMentionInput,
  type MentionInputProps,
} from "@/lib/components/mentions/PeopleMentionInput";
import { CommentSendButton } from "@/lib/components/tasks/_components/CommentSendButton";
import { useCommentFiles } from "@/lib/components/attachments/useCommentFiles";
import { ComposerPlusMenu } from "@/lib/components/chat/_components/ComposerPlusMenu";
import {
  ChatAttachmentPreview,
  describeFailedAttachments,
  useUploadChatAttachments,
} from "@/lib/components/chat/imageAttachments";

type RenderMentionInput = (props: MentionInputProps) => ReactNode;

function renderPeopleMentionInput(props: MentionInputProps) {
  return <PeopleMentionInput {...props} />;
}

const ReplyMentionInputContext = createContext<RenderMentionInput>(
  renderPeopleMentionInput,
);

/**
 * Sets the field every `ReplyComposer` below uses. Eva's routed surfaces pass
 * `CommentMentionInput` (people and `#` data); without it the field offers
 * people only, which needs no router (the preview comments embed).
 */
export function ReplyMentionInputProvider({
  input,
  children,
}: {
  input: RenderMentionInput;
  children: ReactNode;
}) {
  return <ReplyMentionInputContext value={input}>{children}</ReplyMentionInputContext>;
}

interface ReplyComposerProps {
  repoId: Id<"githubRepos"> | undefined;
  onSend: (
    content: string,
    attachmentStorageIds: Id<"_storage">[],
  ) => Promise<unknown>;
  placeholder?: string;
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

function ReplyComposerBody({
  repoId,
  onSend,
  placeholder = "Reply…",
}: ReplyComposerProps) {
  const renderMentionInput = use(ReplyMentionInputContext);
  const mentionRef = useRef<MentionEditorHandle>(null);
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
        {renderMentionInput({
          ref: mentionRef,
          repoId,
          value: text,
          onValueChange: setText,
          onEnterSubmit: handleSubmit,
          placeholder,
          extraPeopleItems: [EVA_MENTION_ITEM],
          className:
            "min-h-8 max-h-36 min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-1.5 shadow-none focus-visible:ring-0",
        })}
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
