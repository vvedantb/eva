import { useQuery } from "convex/react";
import { api } from "@eva/backend";
import { useReplyChime } from "@vvedantb/ui";

export function useAgentReplyChime({
  conversationId,
  isExecuting,
  isOwnTurn,
}: {
  conversationId: string;
  isExecuting: boolean;
  isOwnTurn: boolean;
}): void {
  const flags = useQuery(api.auth.getExperimentalFlags);
  useReplyChime({
    enabled: flags?.replyChime === true && isOwnTurn,
    isStreaming: isExecuting,
    threadId: conversationId,
  });
}
