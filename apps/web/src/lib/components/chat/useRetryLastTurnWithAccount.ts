import { useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import type { ChatEntityRef } from "./sandboxChatSurface";

export function useRetryLastTurnWithAccount(
  entity: ChatEntityRef | undefined,
): (providerAccountId: Id<"userProviderAccounts"> | null) => Promise<null> {
  const retrySessionTurn = useMutation(
    api.sessionWorkflow.retryLastTurnWithAccount,
  );

  return async (providerAccountId: Id<"userProviderAccounts"> | null) =>
    entity
      ? await retrySessionTurn({ chatId: entity.chatId, providerAccountId })
      : null;
}
