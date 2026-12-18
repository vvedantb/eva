import { api, type AIModel, type Id } from "@eva/backend";
import { useQuery } from "convex/react";

export function useTaskChatModel(taskId: Id<"agentTasks">): AIModel | undefined {
  return useQuery(api.sessions.getOwnedWithSeed, { owner: { kind: "task", taskId } })?.model;
}
