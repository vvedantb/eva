import { useState, type ReactNode } from "react";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Markdown,
} from "@vvedantb/ui";
import { VIEW_MESSAGE_LABEL, type ViewedMessageSender } from "@eva/shared";
import { ViewedMessage } from "./MessageBubble";

/**
 * The centered muted line that stands in for a message no person typed: who
 * sent it, then `viewLabel` ("View message" by default), which opens `body`
 * read-only in a dialog titled `title`. The body mounts only while the dialog
 * is open.
 */
export function SystemMessageLine({
  children,
  title,
  heading = title,
  body,
  viewLabel = VIEW_MESSAGE_LABEL,
}: {
  children: ReactNode;
  title: string;
  /** The dialog's header when it is more than `title`, such as a task link. */
  heading?: ReactNode;
  body: ReactNode;
  viewLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex w-full justify-center">
      <div className="flex min-w-0 max-w-full items-center gap-1.5 px-1.5 py-0.5 text-xs text-muted-foreground">
        {children}
        <span aria-hidden className="shrink-0">
          ·
        </span>
        {/* design-check-ignore-next-line — an inline text link, not a control; Button would force control height */}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="shrink-0 whitespace-nowrap rounded-control font-medium text-foreground/80 underline-offset-2 transition-colors hover:text-foreground hover:underline"
        >
          {viewLabel}
        </button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{heading}</DialogTitle>
          </DialogHeader>
          <DialogBody className="text-sm">{body}</DialogBody>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * A system-sent message's line: its label, and its text in the dialog, in the
 * sender's chat bubble (`systemMessageSender`).
 */
export function SentMessageLine({
  label,
  content,
  sender,
}: {
  label: string;
  content: string;
  sender: ViewedMessageSender;
}) {
  return (
    <SystemMessageLine
      title={label}
      body={
        <ViewedMessage sender={sender}>
          <Markdown>{content}</Markdown>
        </ViewedMessage>
      }
    >
      <span className="min-w-0 truncate">{label}</span>
    </SystemMessageLine>
  );
}
