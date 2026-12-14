import { useState, type ReactNode } from "react";
import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import { REVIEW_COMMENT_COPY } from "@eva/shared";
import { formatMessageMeta } from "@eva/shared/dayLabel";
import { Badge, Button, cn } from "@vvedantb/ui";
import { IconCheck, IconMessages, IconSend } from "@tabler/icons-react";
import { UserMessageAvatar } from "@/lib/components/UserMessageAvatar";
import { ReviewCommentMessage } from "@/lib/components/chat/ReviewCommentMessage";
import type {
  ChatBodyMessage,
  ChatRepo,
} from "@/lib/components/chat/chatBodyUtils";
import { catchMutationError } from "@/lib/utils/mutationToast";

/**
 * Prototype (flag `reviewComments`): a quiet comment left while the session
 * was ready for review. It started no turn. "Send to Eva" sends it as a turn
 * once; the card then reads "Sent to Eva". Reply opens its thread.
 */
export function QuietCommentCard({
  message,
  senderName,
  repo,
  onReply,
  threadControl,
}: {
  message: ChatBodyMessage & {
    reviewComment: NonNullable<ChatBodyMessage["reviewComment"]>;
  };
  senderName?: string;
  repo?: ChatRepo;
  onReply?: (messageId: string) => void;
  threadControl: ReactNode;
}) {
  const { reviewComment, annotation } = message;
  const isChangeRequest = reviewComment.label === "change_request";
  return (
    <div className="flex w-full items-start gap-2">
      <div className="mt-2.5 shrink-0">
        <UserMessageAvatar userId={message.userId} size="md" />
      </div>
      <div
        className={cn(
          "min-w-0 flex-1 space-y-2 rounded-surface bg-card p-3 smooth-shadow-ring",
          reviewComment.sentAt !== undefined && "opacity-80",
        )}
      >
        <div className="flex items-center gap-1.5 text-2xs text-muted-foreground">
          {senderName ? (
            <span data-pii className="text-xs font-medium text-foreground">
              {senderName}
            </span>
          ) : null}
          <span className="tabular-nums">
            {formatMessageMeta(message.timestamp)}
          </span>
          <Badge
            variant={isChangeRequest ? "warning" : "secondary"}
            className="ml-auto h-4 shrink-0 px-1.5 text-3xs"
          >
            {REVIEW_COMMENT_COPY.labels[reviewComment.label]}
          </Badge>
        </div>
        {annotation ? (
          <div className="flex min-w-0 items-center gap-1.5 text-2xs text-muted-foreground">
            <span className="min-w-0 truncate rounded-control border border-border bg-background px-1.5 py-0.5 font-mono text-foreground">
              {annotation.element}
            </span>
            <span className="min-w-0 truncate font-mono">
              {annotation.pagePath}
            </span>
          </div>
        ) : null}
        <ReviewCommentMessage text={message.content} repo={repo} />
        <div className="flex flex-wrap items-center gap-1.5">
          {reviewComment.sentAt !== undefined ? (
            <span className="inline-flex items-center gap-1 px-1 text-xs text-muted-foreground">
              <IconCheck className="size-3.5" />
              {REVIEW_COMMENT_COPY.sent}
            </span>
          ) : (
            <SendToEvaButton
              messageId={message._id}
              prominent={isChangeRequest}
            />
          )}
          {onReply && !threadControl ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => onReply(message._id)}
            >
              <IconMessages className="size-3.5" />
              {REVIEW_COMMENT_COPY.reply}
            </Button>
          ) : null}
          {threadControl}
        </div>
      </div>
    </div>
  );
}

function SendToEvaButton({
  messageId,
  prominent,
}: {
  messageId: string;
  prominent: boolean;
}) {
  const send = useMutation(api.sessionWorkflow.sendReviewComment);
  const [isSending, setIsSending] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant={prominent ? "default" : "secondary"}
      className="h-7 px-2.5 text-xs"
      loading={isSending}
      disabled={isSending}
      onClick={() => {
        setIsSending(true);
        const done = () => setIsSending(false);
        void catchMutationError(
          send({ messageId }),
          "Couldn't send the comment to Eva",
          "review-comment-send",
        ).then(done, done);
      }}
    >
      {isSending ? null : <IconSend className="size-3.5" />}
      {REVIEW_COMMENT_COPY.sendToEva}
    </Button>
  );
}
