import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { tokenizedToEditable } from "@/lib/components/mentions";

type SessionChatTarget = {
  kind: "sessionChat";
  sessionId: Id<"sessions">;
  chatId: Id<"sessionChats">;
};

export type ChatDraftTarget = SessionChatTarget;

export type ChatDraftSeed = {
  target: ChatDraftTarget;
  initialDisplay: string;
  tokenMap: Map<string, string>;
};

export function useChatDraftSeed(target: ChatDraftTarget | undefined): {
  isReady: boolean;
  initialDisplay: string;
  tokenMap: Map<string, string>;
} {
  const data = useQuery(
    api.drafts.getForTarget,
    target ? { target } : "skip",
  );

  const isReady = target === undefined || data !== undefined;

  const { displayText, tokenMap } = tokenizedToEditable(data ?? "");

  return { isReady, initialDisplay: displayText, tokenMap };
}
