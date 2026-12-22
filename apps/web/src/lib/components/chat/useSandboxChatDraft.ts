import {
  useChatDraftSeed,
  type ChatDraftSeed,
  type ChatDraftTarget,
} from "./useChatDraftSeed";

export function useSandboxChatDraft(target: ChatDraftTarget | undefined): {
  draftBundle: ChatDraftSeed | undefined;
  isDraftLoading: boolean;
} {
  const draftSeed = useChatDraftSeed(target);
  const draftBundle =
    target && draftSeed.isReady
    ? {
        target,
        initialDisplay: draftSeed.initialDisplay,
        tokenMap: draftSeed.tokenMap,
      }
    : undefined;
  return { draftBundle, isDraftLoading: !draftSeed.isReady };
}
