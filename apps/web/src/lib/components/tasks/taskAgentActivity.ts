import type { Id } from "@eva/backend";
import { useChatTurnOpen } from "@/lib/components/chat/useChatTurnOpen";

export function useTaskAgentActive(
  chatParentId: Id<"sessionChats"> | undefined,
): boolean {
  return useChatTurnOpen(chatParentId) === true;
}
