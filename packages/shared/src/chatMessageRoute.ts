import type { MentionItem } from "./mentionComposer";
import { MENTION_TOKEN_REGEX } from "./mentionText";

/**
 * Who a person's message in a session chat is for (plan
 * `sessions-and-projects.md`, B12): standalone sessions, project task chats
 * and the coordinator alike. A message that `@`-mentions only teammates is a
 * quiet comment between people: it starts no Eva turn, and the teammates are
 * notified. Every other message wakes Eva: no mention, `@Eva`, or `@Eva`
 * together with teammates (Eva leaves their part to them).
 */
export type ChatMessageRoute = "wake" | "quiet";

/**
 * The `@Eva` token id in a chat. Same token shape as a person or data mention
 * (`@[Eva](id)`), so it fits the token pattern (`[a-z0-9_]{16,40}`), but it
 * names no table row. The id keeps its first name so old messages still
 * parse.
 */
export const EVA_MENTION_ID = "eva_coordinator_mention";

/** The `@Eva` row of every chat's mention picker. */
export const EVA_MENTION_ITEM: MentionItem = {
  id: EVA_MENTION_ID,
  label: "Eva",
  badge: "Agent",
};

/** True when `content` holds an `@Eva` token. */
export function mentionsEva(content: string): boolean {
  return content.includes(`](${EVA_MENTION_ID})`);
}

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
