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

/**
 * Where a project's coordinator chat is when a person posts in it.
 * - `new`: Eva has had no turn in it yet, so the message starts her work.
 * - `answering`: Eva pinned a question; this message answers it.
 * - `listening`: anything else; Eva reads along but answers only `@Eva`.
 */
export type ProjectChatStage = "new" | "answering" | "listening";

/**
 * The chat a person's message lands in, which picks its wake rule.
 * - `session`: a session's, quick task's or project task's chat.
 * - `project`: a project's coordinator chat.
 */
export type ChatSurface =
  | { kind: "session" }
  | { kind: "project"; stage: ProjectChatStage };

/**
 * Whether a person's message starts an Eva turn. `@Eva` always wakes her.
 * A project chat that is `listening` keeps every other message quiet. In any
 * other case a message stays quiet only when it `@`-mentions teammates
 * (`mentionedPeople`: teammates other than the author).
 */
export function chatMessageRoute(message: {
  surface: ChatSurface;
  mentionsEva: boolean;
  mentionedPeople: number;
}): ChatMessageRoute {
  if (message.mentionsEva) return "wake";
  const { surface } = message;
  if (surface.kind === "project" && surface.stage === "listening") {
    return "quiet";
  }
  return message.mentionedPeople > 0 ? "quiet" : "wake";
}

/**
 * The client's guess of the server's route for a message it is about to send,
 * for the optimistic paint only (a quiet send shows the bubble with no
 * thinking row). `peopleIds`: the mention picker's teammates; `selfId`: the
 * sender, who does not count. The server decides with the same team filter.
 */
export function expectedChatMessageRoute(
  content: string,
  surface: ChatSurface,
  peopleIds: ReadonlySet<string>,
  selfId: string | undefined,
): ChatMessageRoute {
  const mentioned = new Set<string>();
  for (const match of content.matchAll(MENTION_TOKEN_REGEX)) {
    const id = match[2];
    if (id !== selfId && peopleIds.has(id)) mentioned.add(id);
  }
  return chatMessageRoute({
    surface,
    mentionsEva: mentionsEva(content),
    mentionedPeople: mentioned.size,
  });
}
