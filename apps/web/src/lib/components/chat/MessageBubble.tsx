import type { ReactNode } from "react";
import { cn, Message as AIMessage, MessageContent } from "@vvedantb/ui";
import type { SystemMessageBubble } from "@eva/shared";

/** Eva's and Ave's tinted reply bubble (`bubbleChat` chats). */
export const TINTED_BUBBLE_CLASS =
  "rounded-surface bg-surface-secondary py-2 group-[.is-assistant]:px-3";

/** Every user-side bubble: padding and text colour. */
export const USER_BUBBLE_CLASS =
  "group px-3 py-2 text-foreground group-[.is-user]:text-foreground";

/** Your own message's bubble, on the right. */
export const OWN_BUBBLE_CLASS =
  "rounded-surface bg-primary/10 group-[.is-user]:bg-primary/10";

/**
 * One read-only message in a chat bubble, as `ChatMessage` draws it: `"eva"`
 * on the left in the tinted bubble, `"sent"` on the right in your own bubble.
 * No avatar, sender row or actions; the caller names the sender.
 */
export function MessageBubble({
  bubble,
  children,
}: {
  bubble: SystemMessageBubble;
  children: ReactNode;
}) {
  return bubble === "eva" ? (
    <AIMessage from="assistant">
      <div className="w-fit min-w-0 max-w-full">
        <MessageContent className={TINTED_BUBBLE_CLASS}>{children}</MessageContent>
      </div>
    </AIMessage>
  ) : (
    <AIMessage from="user">
      <MessageContent className={cn(USER_BUBBLE_CLASS, OWN_BUBBLE_CLASS)}>
        {children}
      </MessageContent>
    </AIMessage>
  );
}
