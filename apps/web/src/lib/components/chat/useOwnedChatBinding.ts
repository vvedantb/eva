import { useMutation } from "convex/react";
import {
  api,
  buildTraitsExecutionPayload,
  normalizeAIModel,
  resolveTraitsForDisplay,
  type Id,
} from "@eva/backend";
import { useRepo } from "@/lib/contexts/RepoContext";
import { useAvailableAiModels } from "@/lib/hooks/useAvailableAiModels";
import { useChatModel } from "@/lib/hooks/useChatModel";
import { useSessionTurnPorts } from "@/routes/_repo/$owner/$repo/sessions/_components/useSessionTurnPorts";
import type { OwnedSession } from "@/lib/components/sandbox/useOwnedSession";
import type { SandboxChatBinding } from "./sandboxChatBinding";

export type OwnedChatBindingCommon = Pick<
  SandboxChatBinding,
  "accounts" | "resolveAccountId"
>;

export function useOwnedChatBinding({
  ownedSession,
  ownerLabel,
  prOwner,
  title,
  common,
  stopTarget,
}: {
  ownedSession: OwnedSession;
  ownerLabel: SandboxChatBinding["ownerLabel"];
  prOwner: SandboxChatBinding["prOwner"];
  title: string | undefined;
  common: OwnedChatBindingCommon;
  stopTarget?: { sessionId: Id<"sessions"> };
}): SandboxChatBinding {
  const { repo } = useRepo();
  const { owned, session, chatSource, chatSeed } = ownedSession;
  const chatModel = useChatModel(chatSource, normalizeAIModel(chatSeed?.model));
  const ports = useSessionTurnPorts(
    chatSource,
    common.accounts,
    ownerLabel,
  );
  const stopChat = useMutation(api.chats.stop);
  const { model, chat } = chatModel;
  const traits = chat ? chatModel.traits : (chatSeed?.traits ?? {});
  const providerAccountId =
    chat === undefined && typeof chatSource === "string"
      ? undefined
      : chat
        ? (chat.providerAccountId ?? null)
        : (chatSeed?.providerAccountId ?? null);
  const { options: modelOptions } = useAvailableAiModels(repo._id, model);

  return {
    ...common,
    entity:
      owned?.chatId !== undefined
        ? { kind: "session", sessionId: owned.sessionId, chatId: owned.chatId }
        : undefined,
    chatPending: owned === undefined,
    ownerLabel,
    prOwner,
    active: true,
    doc: title === undefined
      ? undefined
      : {
          title,
          sandboxBranch: session?.sandboxBranch,
          backgroundAgents: chat?.backgroundAgents,
          goal: chat?.goal,
          providerAccountId: chat?.providerAccountId,
        },
    intendedBranch: session?.ownFolder ? undefined : session?.branchName,
    model,
    modelPending: owned === undefined || chatModel.isLoading,
    setModel: chatModel.setModel,
    modelOptions,
    displayTraits: resolveTraitsForDisplay(model, traits),
    executionTraits: buildTraitsExecutionPayload(model, traits),
    onTraitsChange: chatModel.setTraits,
    providerAccountId,
    switchProviderAccount: chatModel.setProviderAccountId,
    isSwitchingAccount: chatModel.isSwitchingAccount,
    ports,
    cancel: () =>
      owned?.chatId !== undefined
        ? stopChat({ target: owned.chatId })
        : stopTarget !== undefined
          ? stopChat({ target: stopTarget.sessionId })
          : Promise.resolve(null),
  };
}
