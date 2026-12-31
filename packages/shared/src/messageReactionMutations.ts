import { api, type Id } from "@eva/backend";
import { useMutation } from "convex/react";
import {
  groupReactions,
  withReaction,
  type MessageReaction,
  type MessageReactionGroup,
  type MessageReactionKey,
} from "./messageReactions";

export type MessageReactionControl = {
  groups: MessageReactionGroup<Id<"users">>[];
  onToggle: (key: MessageReactionKey) => void;
};

/** Builds a message's reaction chips and toggle. The transcript shows a toggle at once. */
export function useMessageReactions(viewerId: Id<"users"> | undefined, onError: () => void) {
  const setReaction = useMutation(api.messages.setReaction).withOptimisticUpdate((store, args) => {
    if (viewerId === undefined) return;
    for (const { args: queryArgs, value } of store.getAllQueries(api.messages.listByParent)) {
      if (!value?.some((row) => row._id === args.messageId)) continue;
      store.setQuery(
        api.messages.listByParent,
        queryArgs,
        value.map((row) =>
          row._id === args.messageId
            ? { ...row, reactions: withReaction(row.reactions, { key: args.key, by: viewerId }, args.on) }
            : row,
        ),
      );
    }
  });
  return (
    messageId: string,
    reactions: readonly MessageReaction<Id<"users">>[] | undefined,
  ): MessageReactionControl => {
    const groups = groupReactions(reactions, viewerId);
    return {
      groups,
      onToggle: (key) => {
        const on = !groups.some((group) => group.key === key && group.mine);
        setReaction({ messageId, key, on }).catch(onError);
      },
    };
  };
}
