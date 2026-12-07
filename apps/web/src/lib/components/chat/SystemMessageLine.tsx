import { useState, type ReactNode } from "react";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Markdown,
} from "@vvedantb/ui";
import { VIEW_MESSAGE_LABEL } from "@eva/shared";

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
    <>
      <SystemLine>
        {children}
        <span aria-hidden>·</span>
        <SystemLineLink onClick={() => setOpen(true)}>
          {VIEW_MESSAGE_LABEL}
        </SystemLineLink>
      </SystemLine>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <DialogBody className="text-sm">{body}</DialogBody>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The centered muted row every system line sits in. */
export function SystemLine({ children }: { children: ReactNode }) {
  return (
    <div className="flex w-full justify-center">
      <div className="flex min-w-0 max-w-full items-center gap-1.5 px-1.5 py-0.5 text-xs text-muted-foreground">
        {children}
      </div>
    </div>
  );
}

/** An inline text link on a system line ("View message", "#12"). */
export function SystemLineLink({
  children,
  onClick,
  ariaLabel,
}: {
  children: ReactNode;
  onClick: () => void;
  ariaLabel?: string;
}) {
  return (
    // design-check-ignore-next-line — an inline text link, not a control; Button would force control height
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className="shrink-0 rounded-control font-medium text-foreground/80 underline-offset-2 transition-colors hover:text-foreground hover:underline"
    >
      {children}
    </button>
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
