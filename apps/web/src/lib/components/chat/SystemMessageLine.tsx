import { createContext, use, useState, type ReactNode } from "react";
import { Markdown } from "@vvedantb/ui";
import { VIEW_MESSAGE_LABEL } from "@eva/shared";

/**
 * Opens a system-sent message, read-only, in the thread panel over the chat.
 * Provided by `SubagentThreadLayer`; outside it the line expands in place.
 */
export const ViewSystemMessageContext = createContext<
  ((messageId: string) => void) | undefined
>(undefined);

/**
 * The centered muted line that stands in for a message no person typed: who
 * sent it, then "View message".
 */
export function SystemMessageLine({
  children,
  onView,
}: {
  children: ReactNode;
  onView?: () => void;
}) {
  return (
    <div className="flex w-full justify-center">
      <div className="flex min-w-0 max-w-full items-center gap-1.5 px-1.5 py-0.5 text-xs text-muted-foreground">
        {children}
        {onView ? (
          <>
            <span aria-hidden>·</span>
            {/* design-check-ignore-next-line — an inline text link, not a control; Button would force control height */}
            <button
              type="button"
              onClick={onView}
              className="shrink-0 rounded-control font-medium text-foreground/80 underline-offset-2 transition-colors hover:text-foreground hover:underline"
            >
              {VIEW_MESSAGE_LABEL}
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}

/**
 * A system-sent message's line. In the thread panel when a layer provides
 * one, else the text opens under the line.
 */
export function SentMessageLine({
  messageId,
  label,
  content,
}: {
  messageId: string;
  label: string;
  content: string;
}) {
  const view = use(ViewSystemMessageContext);
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="flex w-full flex-col gap-1">
      <SystemMessageLine
        onView={
          view ? () => view(messageId) : () => setExpanded((open) => !open)
        }
      >
        <span className="min-w-0 truncate">{label}</span>
      </SystemMessageLine>
      {expanded && !view ? (
        <div className="mx-auto w-full max-w-prose rounded-surface bg-surface-secondary px-3 py-2 text-sm">
          <Markdown>{content}</Markdown>
        </div>
      ) : null}
    </div>
  );
}
