import { useMutation } from "convex/react";
import {
  api,
  buildTraitsExecutionPayload,
  normalizeAIModel,
  resolveTraitsForDisplay,
  type Doc,
} from "@eva/backend";
import { useRepo } from "@/lib/contexts/RepoContext";
import {
  useAvailableAiModels,
  useSessionOwnerProviderAccounts,
} from "@/lib/hooks/useAvailableAiModels";
import { useChatModel } from "@/lib/hooks/useChatModel";
import type { SandboxChatBinding } from "@/lib/components/chat/sandboxChatBinding";
import { useSessionTurnPorts } from "./useSessionTurnPorts";

export function useSessionChatBinding({
  session,
  chat,
  isRouteActive,
}: {
  session: Doc<"sessions">;
  chat: Doc<"sessionChats">;
  isRouteActive: boolean;
}): SandboxChatBinding {
  const { repo } = useRepo();
  const sessionId = session._id;
  const chatId = chat._id;
  const accounts = useSessionOwnerProviderAccounts(sessionId, isRouteActive);
  const chatModel = useChatModel(
    chatId,
    normalizeAIModel(repo.defaultModel),
    isRouteActive,
  );
  const { model, traits, providerAccountId } = chatModel;
  const { options: modelOptions } = useAvailableAiModels(repo._id, model);
  const ports = useSessionTurnPorts(chatId, accounts.options, "session");
  const stopChat = useMutation(api.chats.stop);

  return {
    entity: { kind: "session", sessionId, chatId },
    chatPending: false,
    ownerLabel: "session",
    prOwner: { kind: "session", sessionId },
    active: isRouteActive,
    doc: {
      title: session.title,
      sandboxBranch: session.sandboxBranch,
      backgroundAgents: chat.backgroundAgents,
      goal: chat.goal,
      providerAccountId: providerAccountId ?? undefined,
    },
    intendedBranch: session.ownFolder ? undefined : session.branchName,
    model,
    modelPending: chatModel.isLoading,
    setModel: chatModel.setModel,
    modelOptions,
    displayTraits: resolveTraitsForDisplay(model, traits),
    executionTraits: buildTraitsExecutionPayload(model, traits),
    onTraitsChange: chatModel.setTraits,
    providerAccountId,
    accounts: accounts.options,
    resolveAccountId: accounts.resolveId,
    switchProviderAccount: chatModel.setProviderAccountId,
    isSwitchingAccount: chatModel.isSwitchingAccount,
    ports,
    cancel: () => stopChat({ target: chatId }),
  };
}
