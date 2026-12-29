import { isSystemSentMessage, type ChatUserAttribution } from "./teammateMessages";

/** The reactions a chat message can carry, in menu order. The phone's hold menu fits six. */
export const MESSAGE_REACTION_KEYS = ["thumbs_up", "check", "cross", "heart", "tada", "eyes"] as const;

export type MessageReactionKey = (typeof MESSAGE_REACTION_KEYS)[number];

export const MESSAGE_REACTIONS: Record<MessageReactionKey, { emoji: string; label: string }> = {
  thumbs_up: { emoji: "👍", label: "Thumbs up" },
  check: { emoji: "✅", label: "Yes" },
  cross: { emoji: "❌", label: "No" },
  heart: { emoji: "❤️", label: "Heart" },
  tada: { emoji: "🎉", label: "Celebrate" },
  eyes: { emoji: "👀", label: "Looking" },
};

export const EVA_REACTOR = "eva";

/** One reaction by one reactor: a user id, or `EVA_REACTOR`. */
export type MessageReaction<TUserId extends string = string> = {
  key: MessageReactionKey;
  by: TUserId | typeof EVA_REACTOR;
};

/** People's messages and Eva's replies take reactions; alerts and automatic lines do not. */
export function canReactTo(message: ChatUserAttribution): boolean {
  return message.isSystemAlert !== true && !isSystemSentMessage(message);
}

/** The list with one reaction on or off. Undefined when none is left, so the field clears. */
export function withReaction<TUserId extends string>(
  reactions: readonly MessageReaction<TUserId>[] | undefined,
  reaction: MessageReaction<TUserId>,
  on: boolean,
): MessageReaction<TUserId>[] | undefined {
  const rest = (reactions ?? []).filter((row) => row.key !== reaction.key || row.by !== reaction.by);
  const next = on ? [...rest, reaction] : rest;
  return next.length > 0 ? next : undefined;
}

export type MessageReactionGroup<TUserId extends string = string> = {
  key: MessageReactionKey;
  emoji: string;
  label: string;
  by: MessageReaction<TUserId>["by"][];
  mine: boolean;
};

/** One group per reaction in use, in menu order. */
export function groupReactions<TUserId extends string>(
  reactions: readonly MessageReaction<TUserId>[] | undefined,
  viewerId: TUserId | undefined,
): MessageReactionGroup<TUserId>[] {
  return MESSAGE_REACTION_KEYS.flatMap((key) => {
    const by = (reactions ?? []).filter((row) => row.key === key).map((row) => row.by);
    return by.length === 0
      ? []
      : [{ key, ...MESSAGE_REACTIONS[key], by, mine: by.some((id) => id === viewerId) }];
  });
}

/** The order a list of reactors shows: the viewer, then Eva, then everyone else. */
export function orderedReactors<TUserId extends string>(
  by: MessageReactionGroup<TUserId>["by"],
  viewerId: TUserId | null | undefined,
): MessageReactionGroup<TUserId>["by"] {
  const rank = (id: TUserId | typeof EVA_REACTOR) => (id === viewerId ? 0 : id === EVA_REACTOR ? 1 : 2);
  return [...by].sort((a, b) => rank(a) - rank(b));
}

const ANSWER_TEXT: Partial<Record<MessageReactionKey, string>> = { check: "Yes", cross: "No" };

/** The message a reaction sends when it answers Eva's question: "✅ Yes" or "❌ No". */
export function reactionAnswer(key: MessageReactionKey): string | undefined {
  const text = ANSWER_TEXT[key];
  return text === undefined ? undefined : `${MESSAGE_REACTIONS[key].emoji} ${text}`;
}

const OPEN_QUESTION = /^(?:who|whom|whose|what|which|when|where|why|how)\b/i;

/** Whether a reply's last paragraph asks something that "yes" or "no" answers. */
export function endsWithYesNoQuestion(content: string): boolean {
  const prose = content
    .replace(/(```|~~~)[\s\S]*?(?:\1|$)/g, "")
    .replace(/`[^`\n]*`/g, "code")
    .replace(/\]\([^)\s]*\)/g, "]")
    .replace(/https?:\/\/\S+/g, "link")
    .trim();
  const last = prose.split(/\n\s*\n/).at(-1) ?? "";
  const questions = last.match(/[^.?!\n]+\?(?![\w=&])/g) ?? [];
  return questions.some((question) => !OPEN_QUESTION.test(question.replace(/^[^\p{L}]+/u, "")));
}
