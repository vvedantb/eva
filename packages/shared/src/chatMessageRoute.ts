import type { MentionItem } from "./mentionComposer";
import { MENTION_TOKEN_REGEX } from "./mentionText";
import { EVA_MENTION_ID, mentionsEva, type ChatMessageRoute } from "./evaMention";

export { EVA_MENTION_ID, mentionsEva, type ChatMessageRoute };

/** The `@Eva` row of every chat's mention picker. */
export const EVA_MENTION_ITEM: MentionItem = {
  id: EVA_MENTION_ID,
  label: "Eva",
  badge: "Agent",
};

/** `"quiet"` when `mentionedPeople` (teammates other than the author) is above zero and Eva is not mentioned. */
export function chatMessageRoute(message: {
  mentionsEva: boolean;
  mentionedPeople: number;
}): ChatMessageRoute {
  return message.mentionedPeople > 0 && !message.mentionsEva ? "quiet" : "wake";
}

/**
 * The client's guess of the server's route for a message it is about to send,
 * for the optimistic paint only (a quiet send shows the bubble with no
 * thinking row). `peopleIds`: the mention picker's teammates; `selfId`: the
 * sender, who does not count. The server decides with the same team filter.
 */
export function expectedChatMessageRoute(
  content: string,
  peopleIds: ReadonlySet<string>,
  selfId: string | undefined,
): ChatMessageRoute {
  const mentioned = new Set<string>();
  for (const match of content.matchAll(MENTION_TOKEN_REGEX)) {
    const id = match[2];
    if (id !== selfId && peopleIds.has(id)) mentioned.add(id);
  }
  return chatMessageRoute({
    mentionsEva: mentionsEva(content),
    mentionedPeople: mentioned.size,
  });
}
