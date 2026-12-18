import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";

export function useChatUnread(
  chatId: Id<"sessionChats"> | undefined,
): boolean {
  const state = useQuery(
    api.chatReads.isUnread,
    chatId ? { parentId: chatId } : "skip",
  );
  return state?.hasUnread === true;
}
