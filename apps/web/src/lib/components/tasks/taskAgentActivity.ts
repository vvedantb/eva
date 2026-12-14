import type { Id } from "@eva/backend";
import { useChatTurnExecuting } from "@/lib/components/chat/useChatTurnExecuting";

/**
 * Eva is working on this task right now: a turn is executing in its chat (a
 * run is a chat turn), synthetic turns included, by the rule the task's chat
 * uses (`isChatTurnExecuting`).
 *
 * Presentation only: the kanban column and the status badge stay keyed off the
 * persisted `status`, so this never moves a card between columns.
 */
export function useTaskAgentActive(
  chatParentId: Id<"sessionChats"> | undefined,
): boolean {
  return useChatTurnExecuting(chatParentId) === true;
}
