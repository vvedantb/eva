import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import type { OptimisticLocalStore } from "convex/browser";
import type { FunctionArgs, FunctionReturnType } from "convex/server";

type ChatTurnEntityId = FunctionArgs<
  typeof api.turns.getChatStatus
>["entityId"];

export function useChatTurnStatus(
  entityId: ChatTurnEntityId | undefined,
): FunctionReturnType<typeof api.turns.getChatStatus> | undefined {
  return useQuery(
    api.turns.getChatStatus,
    entityId === undefined ? "skip" : { entityId },
  );
}

export function useChatTurnOpen(
  entityId: ChatTurnEntityId | undefined,
): boolean | undefined {
  const status = useChatTurnStatus(entityId);
  return status === undefined ? undefined : status !== null;
}

export function openChatTurnOptimistically(
  localStore: OptimisticLocalStore,
  entityId: ChatTurnEntityId,
): void {
  const args = { entityId };
  if (localStore.getQuery(api.turns.getChatStatus, args)) return;
  localStore.setQuery(api.turns.getChatStatus, args, { source: "legacy" });
}
