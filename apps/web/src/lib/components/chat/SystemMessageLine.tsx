import { useState, type ReactNode } from "react";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Markdown,
} from "@vvedantb/ui";
import { EVA_SENDER_NAME, VIEW_MESSAGE_LABEL } from "@eva/shared";
import { EvaIcon } from "@/lib/components/EvaIcon";

/**
 * The centered muted line that stands in for a message no person typed: who
 * sent it, then "View message", which opens `body` read-only in a dialog
 * titled `title`. The body mounts only while the dialog is open.
 */
export function SystemMessageLine({
  children,
  title,
  body,
}: {
  children: ReactNode;
  title: string;
  body: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex w-full justify-center">
      <div className="flex min-w-0 max-w-full items-center gap-1.5 px-1.5 py-0.5 text-xs text-muted-foreground">
        {children}
        <span aria-hidden>·</span>
        {/* design-check-ignore-next-line — an inline text link, not a control; Button would force control height */}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="shrink-0 rounded-control font-medium text-foreground/80 underline-offset-2 transition-colors hover:text-foreground hover:underline"
        >
          {VIEW_MESSAGE_LABEL}
        </button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <DialogBody className="text-sm">{body}</DialogBody>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * A message Eva wrote, laid out as a teammate's: the Eva mark and "Eva" in a
 * row, then the text, with no bubble.
 */
export function EvaMessage({ content }: { content: string }) {
  return (
    <div className="flex min-w-0 max-w-full flex-col gap-1 self-start">
      <div className="flex items-center gap-2">
        <EvaIcon size={16} label={null} disc={false} />
        <span className="text-2xs font-medium text-muted-foreground">
          {EVA_SENDER_NAME}
        </span>
      </div>
      <div className="min-w-0 pl-6 text-sm">
        <Markdown>{content}</Markdown>
      </div>
    </div>
  );
}

/** A system-sent message's line: its label, and its text in the dialog. */
export function SentMessageLine({
  label,
  content,
}: {
  label: string;
  content: string;
}) {
  return (
    <SystemMessageLine title={label} body={<Markdown>{content}</Markdown>}>
      <span className="min-w-0 truncate">{label}</span>
    </SystemMessageLine>
  );
}
