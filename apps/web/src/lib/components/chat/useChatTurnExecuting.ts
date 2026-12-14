import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import type { OptimisticLocalStore } from "convex/browser";
import type { FunctionArgs } from "convex/server";
import { isChatTurnExecuting } from "@eva/shared";
import { useChatTranscript } from "@/lib/hooks/useChatTranscript";

type ChatTurnEntityId = FunctionArgs<
  typeof api.turns.getChatStatus
>["entityId"];

/**
 * Whether one chat has a turn executing, by the same rule its open chat uses
 * (`isChatTurnExecuting`): a stale open status does not count once the turn's
 * reply has finished. For headers, footers and auto-wake on a page that shows
 * the chat. `undefined` while the status loads, which callers treat as busy.
 */
export function useChatTurnExecuting(
  entityId: ChatTurnEntityId | undefined,
): boolean | undefined {
  const status = useQuery(
    api.turns.getChatStatus,
    entityId === undefined ? "skip" : { entityId },
  );
  const messages = useChatTranscript(entityId ?? "skip");
  if (status === undefined) return undefined;
  return isChatTurnExecuting({ status, messages });
}

/**
 * Optimistic update for a send the client expects to start (`chats.send`):
 * marks the chat's turn open at once, so a second send before the server
 * answers queues behind this
 * one instead of racing it. No turn id exists yet, so it uses the `legacy`
 * shape. The server's real status replaces it when the mutation lands, which
 * also undoes it when the server queued the send or rejected it.
 */
export function openChatTurnOptimistically(
  localStore: OptimisticLocalStore,
  entityId: ChatTurnEntityId,
): void {
  const args = { entityId };
  if (localStore.getQuery(api.turns.getChatStatus, args)) return;
  localStore.setQuery(api.turns.getChatStatus, args, { source: "legacy" });
}
