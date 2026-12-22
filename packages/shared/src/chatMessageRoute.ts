import type { PickerItem } from "./mentionPicker";
import { MENTION_TOKEN_REGEX } from "./mentionText";
import { EVA_MENTION_ID, mentionsEva, type ChatMessageRoute } from "./evaMention";
import { chatPeople } from "./teammateMessages";

export { EVA_MENTION_ID, mentionsEva, type ChatMessageRoute };

export const EVA_MENTION_ITEM: PickerItem = {
  id: EVA_MENTION_ID,
  label: "Eva",
  badge: "Agent",
};

export type ProjectChatStage = "new" | "answering" | "oneOnOne" | "group";

export type ProjectChatFacts = {
  pinnedQuestion: { askedAt: number } | undefined;
  evaFirstTurn: "pending" | "done";
  posterIds: readonly string[] | undefined;
  authorId: string | undefined;
};

export function projectChatStage(facts: ProjectChatFacts): ProjectChatStage {
  if (facts.pinnedQuestion !== undefined) return "answering";
  if (facts.evaFirstTurn === "pending") return "new";
  return chatPeople([...(facts.posterIds ?? []), facts.authorId]) === "many"
    ? "group"
    : "oneOnOne";
}

export type ChatSurface =
  | { kind: "session" }
  | { kind: "project"; stage: ProjectChatStage };

export function chatMessageRoute(message: {
  surface: ChatSurface;
  mentionsEva: boolean;
  mentionedPeople: number;
}): ChatMessageRoute {
  if (message.mentionsEva) return "wake";
  const { surface } = message;
  if (surface.kind === "project" && surface.stage === "group") {
    return "quiet";
  }
  return message.mentionedPeople > 0 ? "quiet" : "wake";
}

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
