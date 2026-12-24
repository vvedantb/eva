import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import { Button } from "@vvedantb/ui";
import { IconArrowBackUp, IconArrowUpRight } from "@tabler/icons-react";
import { Kbd } from "@/lib/components/ui/KeyCap";
import { catchMutationError } from "@/lib/utils/mutationToast";
import type { InboxRow } from "@eva/shared/inbox";

export function InboxActionBar({
  row,
  onAnswer,
  onOpen,
  onDismiss,
}: {
  row: InboxRow;
  onAnswer: () => void;
  onOpen: (() => void) | undefined;
  onDismiss: (() => void) | undefined;
}) {
  const retry = useMutation(api.sessions.startExecution);
  const { sessionId, prUrl } = row;
  const buttonClass = "h-7 gap-1.5 text-xs";
  return (
    <div className="flex shrink-0 items-center gap-2 border-t border-border px-3 py-2">
      {row.action === "reply" ? (
        <Button size="sm" className={buttonClass} onClick={onAnswer}>
          <IconArrowBackUp size={14} />
          Reply
          <Kbd hotkey="R" />
        </Button>
      ) : null}
      {row.action === "answer" ? (
        <Button size="sm" className={buttonClass} onClick={onAnswer}>
          Answer
          <Kbd hotkey="Q" />
        </Button>
      ) : null}
      {row.action === "review" && prUrl ? (
        <Button size="sm" className={buttonClass} asChild>
          <a href={prUrl} target="_blank" rel="noreferrer">
            Review PR
          </a>
        </Button>
      ) : null}
      {row.action === "retry" && sessionId ? (
        <Button
          size="sm"
          className={buttonClass}
          onClick={() =>
            void catchMutationError(
              retry({ id: sessionId }),
              "Couldn't retry the task",
              "inbox-retry",
            )
          }
        >
          Retry
        </Button>
      ) : null}
      {onDismiss ? (
        <Button size="sm" variant="outline" className={buttonClass} onClick={onDismiss}>
          Dismiss
          <Kbd hotkey="E" />
        </Button>
      ) : null}
      {onOpen ? (
        <Button size="sm" variant="ghost" className={buttonClass} onClick={onOpen}>
          Open
          <IconArrowUpRight size={14} />
        </Button>
      ) : null}
    </div>
  );
}
