import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { toastIfChatHidden } from "@/lib/components/chat/toastIfChatHidden";
import type { ChatDraftTarget } from "@/lib/components/chat/useChatDraftSeed";

export function useSeedChatDraft(
  target: ChatDraftTarget,
): (text: string) => Promise<void> {
  const existing = useQuery(api.drafts.getForTarget, { target });
  const setDraft = useMutation(api.drafts.set);

  return async (text: string) => {
    const current = existing ?? "";
    const content =
      current.trim().length === 0 ? text : `${current}\n\n${text}`;
    await setDraft({ target, content });
    toastIfChatHidden("Added to your chat draft");
  };
}
