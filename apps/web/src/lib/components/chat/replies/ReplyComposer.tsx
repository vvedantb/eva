import {
  createContext,
  use,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { IconArrowBackUp } from "@vvedantb/ui/icons";
import { Button, PromptInputProvider, chatInputContainerClass, cn, toast } from "@vvedantb/ui";
import type { Id } from "@eva/backend";
import { EVA_MENTION_ITEM } from "@eva/shared";
import type { SecretTarget } from "@eva/shared/pastedSecrets";
import type { PreviewCommentRequest } from "@eva/shared/previewComments";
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

const EVA_TOKEN = new Map([[`@${EVA_MENTION_ITEM.label}`, EVA_MENTION_ITEM.id]]);

type RenderMentionInput = (props: MentionInputProps) => ReactNode;

function renderPeopleMentionInput(props: MentionInputProps) {
  return <PeopleMentionInput {...props} />;
}

const ReplyMentionInputContext = createContext<RenderMentionInput>(
  renderPeopleMentionInput,
);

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
  request?: PreviewCommentRequest | null;
  secretTarget?: SecretTarget;
}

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
  request = null,
  secretTarget,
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
    } catch (err) {
      console.error("Failed to post reply:", err);
      toast.error("Could not post the reply. Your text has been kept.");
    }
    flushSync(() => setPhase("editing"));
    mention?.focus();
  };

  const fillRequest = (text: string) => {
    mentionRef.current?.addTokenMap(EVA_TOKEN);
    setText(`@${EVA_MENTION_ITEM.label} ${text}`);
    mentionRef.current?.focus();
  };

  return (
    <>
    {request && text === "" ? (
      <Button
        size="sm"
        variant="secondary"
        className="mb-2 h-7 px-2 text-xs"
        onClick={() => fillRequest(request.text)}
      >
        <IconArrowBackUp className="size-3.5" aria-hidden />
        {request.label}
      </Button>
    ) : null}
    <div
      data-thread-composer
      className={cn("rounded-surface px-3 py-2", chatInputContainerClass)}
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
          disabled: phase === "sending",
          placeholder,
          extraPeopleItems: [EVA_MENTION_ITEM],
          secretTarget,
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
    </>
  );
}
