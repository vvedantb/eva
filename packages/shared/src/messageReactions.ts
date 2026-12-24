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
