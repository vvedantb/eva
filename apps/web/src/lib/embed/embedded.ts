import { useSyncExternalStore } from "react";
import { z } from "zod";
import { isInternalAppHref } from "@eva/shared/safeUrl";

export const embedReadyMessage = z.object({
  type: z.literal("eva:embed-ready"),
});

export const embedNavigateMessage = z.object({
  type: z.literal("eva:embed-navigate"),
  href: z.string().refine(isInternalAppHref),
  chatOnly: z.boolean(),
});

export const embedFocusMessage = z.object({
  type: z.literal("eva:embed-focus"),
  target: z.enum(["question", "thread", "composer"]),
});

export const embedAskReplyMessage = z.object({
  type: z.literal("eva:embed-ask-reply"),
  askId: z.string(),
});

export function embedAskReply(
  askId: string,
): z.input<typeof embedAskReplyMessage> {
  return { type: embedAskReplyMessage.shape.type.value, askId };
}

export const EMBED_READY_MESSAGE: z.infer<typeof embedReadyMessage> = {
  type: embedReadyMessage.shape.type.value,
};

export function embedNavigate(
  href: string,
  chatOnly: boolean,
): z.input<typeof embedNavigateMessage> {
  return { type: embedNavigateMessage.shape.type.value, href, chatOnly };
}

export function embedFocus(
  target: z.infer<typeof embedFocusMessage>["target"],
): z.input<typeof embedFocusMessage> {
  return { type: embedFocusMessage.shape.type.value, target };
}

function detectEmbedded(): boolean {
  if (typeof window === "undefined") return false;
  if (window.self === window.top) return false;
  try {
    return window.parent.location.origin === window.location.origin;
  } catch {
    return false;
  }
}

export const IS_EMBEDDED = detectEmbedded();

export const EMBED_CHAT_ONLY_NAME = "eva-embed-chat";

let embedChatOnly = IS_EMBEDDED && window.name === EMBED_CHAT_ONLY_NAME;
const chatOnlyListeners = new Set<() => void>();

export function setEmbedChatOnly(next: boolean): void {
  if (embedChatOnly === next) return;
  embedChatOnly = next;
  for (const listener of chatOnlyListeners) listener();
}

function subscribeChatOnly(listener: () => void): () => void {
  chatOnlyListeners.add(listener);
  return () => chatOnlyListeners.delete(listener);
}

export function useEmbedChatOnly(): boolean {
  return useSyncExternalStore(
    subscribeChatOnly,
    () => embedChatOnly,
    () => false,
  );
}
