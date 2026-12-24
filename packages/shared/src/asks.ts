import type { api, Id } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { createCitation, type AssistantCitation } from "./assistantCitation";
import type { MentionItem } from "./mentionComposer";

/** Someone's open request to the user in a chat, shown as a card above the message box. */
export type ChatAsk = FunctionReturnType<typeof api.asks.listForChat>[number];

/** Leaves out the asks being answered: their quote is already in the message box. */
export function askCards(
  asks: readonly ChatAsk[],
  quotes: readonly AssistantCitation[],
): ChatAsk[] {
  return asks.filter(
    (ask) => !quotes.some((quote) => quote.messageId === ask.message?.messageId),
  );
}

/**
 * What Reply puts in the message box: the ask as a quote, and its asker as a
 * mention, which closes the ask and keeps the message between people.
 */
export function askReply(ask: ChatAsk): {
  quote: AssistantCitation | null;
  mention: MentionItem<Id<"users">> | null;
} {
  const quote = ask.message
    ? createCitation({ ...ask.message, author: "user", kind: "reply" })
    : null;
  return {
    quote: quote && { ...quote, from: ask.name, sentAt: ask.message?.sentAt },
    mention: ask.askedBy
      ? { id: ask.askedBy, label: ask.name, badge: "Person", personUserId: ask.askedBy }
      : null,
  };
}
