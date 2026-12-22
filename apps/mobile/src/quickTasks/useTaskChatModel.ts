import { api, type AIModel, type Id } from "@eva/backend";
import { useQuery } from "convex/react";

export function useTaskChatModel(sessionId: Id<"sessions">): AIModel | undefined {
  return useQuery(api.sessions.getOwnedWithSeed, { owner: { kind: "work", sessionId } })?.model;
}
