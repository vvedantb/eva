import type { ReactNode } from "react";
import { IconChecklist } from "@tabler/icons-react";
import { cn, Message as AIMessage, MessageContent } from "@vvedantb/ui";
import type { ViewedMessageSender } from "@eva/shared";
import { EvaSenderRow, SenderRow } from "./EvaSenderRow";

/** Eva's and Ave's tinted reply bubble (`bubbleChat` chats). */
export const TINTED_BUBBLE_CLASS =
  "rounded-surface bg-surface-secondary py-2 group-[.is-assistant]:px-3";

/** Every user-side bubble: padding and text colour. */
export const USER_BUBBLE_CLASS =
  "group px-3 py-2 text-foreground group-[.is-user]:text-foreground";

/** Your own message's bubble, on the right. */
export const OWN_BUBBLE_CLASS =
  "rounded-surface bg-primary/10 group-[.is-user]:bg-primary/10";

/** A teammate's bubble, on the left; its corners come from `sideBubbleRadius`. */
export const SIDE_BUBBLE_CLASS =
  "bg-secondary group-[.is-user]:ml-0 group-[.is-user]:bg-secondary";

/** A side bubble's corners: square at the bottom left, against the avatar, unless the next bubble joins it. */
export function sideBubbleRadius(joinsNext: boolean): string {
  const r = "clamp(0.75rem, var(--radius), 1rem)";
  return joinsNext ? r : `${r} ${r} ${r} 0`;
}

/**
 * One read-only message under "View message", on the left: its sender row
 * (Eva or the task) over its bubble (`ViewedMessageSender`). No actions.
 */
export function ViewedMessage({
  sender,
  at,
  children,
}: {
  sender: ViewedMessageSender;
  at?: number;
  children: ReactNode;
}) {
  const tinted = sender.kind === "eva" || sender.kind === "ave";
  return (
    <AIMessage from="assistant" className="gap-1">
      {sender.kind === "eva" ? <EvaSenderRow at={at} /> : null}
      {sender.kind === "task" ? (
        <SenderRow
          icon={<IconChecklist aria-hidden className="size-4 shrink-0" />}
          name={sender.label}
          at={at}
        />
      ) : null}
      <div className="w-fit min-w-0 max-w-full">
        {tinted ? (
          <MessageContent className={TINTED_BUBBLE_CLASS}>
            {children}
          </MessageContent>
        ) : (
          <MessageContent
            className={cn(SIDE_BUBBLE_CLASS, "py-2 group-[.is-assistant]:px-3")}
            style={{ borderRadius: sideBubbleRadius(true) }}
          >
            {children}
          </MessageContent>
        )}
      </div>
    </AIMessage>
  );
}
