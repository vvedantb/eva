import { api, type Id } from "@eva/backend";
import type { useQuery as convexUseQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import {
  firstNameByUserId,
  otherUserIdsInChat,
  type ChatUserAttribution,
} from "./teammateMessages";

export type ChatTeammate = FunctionReturnType<typeof api.users.getMany>[number];

export function chatTeammatesHook(useQuery: typeof convexUseQuery) {
  return function useChatTeammates(
    messages: ReadonlyArray<ChatUserAttribution<Id<"users">>>,
    currentUserId: Id<"users"> | undefined,
    chatKey: string | null,
  ) {
    const ids = otherUserIdsInChat(messages, currentUserId);
    const result = useQuery(
      api.users.getMany,
      ids.length > 0 ? { ids } : "skip",
    );
    const [held, setHeld] = useState({ chatKey, profiles: result });
    if (
      result !== undefined &&
      (result !== held.profiles || chatKey !== held.chatKey)
    ) {
      setHeld({ chatKey, profiles: result });
    }
    const profiles =
      result ?? (chatKey === held.chatKey ? held.profiles : undefined);
    return {
      loading: ids.length > 0 && profiles === undefined,
      byId: new Map((profiles ?? []).map((user) => [user._id, user])),
      firstNames: firstNameByUserId(profiles ?? []),
    };
  };
}
