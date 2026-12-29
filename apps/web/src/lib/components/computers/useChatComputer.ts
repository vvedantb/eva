import { api, type Id } from "@eva/backend";
import { useNow } from "@eva/shared/clock";
import { chatComputer, COMPUTER_CLOCK_MS } from "@eva/shared/computers";
import { useQuery } from "convex-helpers/react/cache/hooks";

/** The computer a chat runs on, or null for a chat in the cloud. */
export function useChatComputer(sessionId: Id<"sessions">) {
  const machine = useQuery(api.sessions.machine, { id: sessionId });
  const now = useNow(COMPUTER_CLOCK_MS);
  return chatComputer(machine, now);
}
