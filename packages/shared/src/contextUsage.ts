import type { Id } from "@eva/backend";

/** Whose runs the context meter adds up: the project's when there is one, else the chat's. */
export function contextUsageScope(
  projectId: Id<"projects"> | undefined,
  chatId: string | undefined,
) {
  if (projectId !== undefined) return { kind: "project" as const, projectId };
  return chatId === undefined
    ? undefined
    : { kind: "chat" as const, entityId: chatId };
}

export const CONTEXT_OVERLOAD_RATIO = 0.9;

export function contextUsedRatio(
  usedTokens: number,
  maxTokens: number | null,
): number {
  if (maxTokens === null || maxTokens <= 0) return 0;
  return usedTokens / maxTokens;
}

export function contextCompactsAutomatically(model: string): boolean {
  return model === "-" || model.includes("claude");
}

