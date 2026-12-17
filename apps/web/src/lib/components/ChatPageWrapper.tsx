import { cn, buttonTrackClass } from "@vvedantb/ui";

/**
 * Chat header actions on one shared trough: the package `buttonTrackClass`.
 * Session, task and project chats all use it.
 */
export const CHAT_HEADER_ACTIONS_CLASS = cn(
  buttonTrackClass,
  "flex-wrap justify-end",
);

/**
 * The compact header row of every chat page (session, quick task, project):
 * left title, an optional centre (below the row on phones), right actions.
 * One row so the pages keep the same height and inset.
 */
export function ChatHeaderRow({
  left,
  center,
  right,
}: {
  left?: React.ReactNode;
  center?: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative flex w-full items-center justify-between gap-1 p-2 sm:gap-2 sm:px-3 sm:py-2",
        center ? "max-sm:flex-wrap" : undefined,
      )}
    >
      {left ? (
        <div
          className={cn(
            "flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden sm:gap-2",
            center ? "sm:max-w-[calc(50%-6rem)]" : undefined,
          )}
        >
          {left}
        </div>
      ) : (
        <div />
      )}
      {center ? (
        <div className="max-sm:order-last max-sm:w-full sm:absolute sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2">
          {center}
        </div>
      ) : null}
      {right}
    </div>
  );
}
