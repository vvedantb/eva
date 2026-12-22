import { useChatTranscript } from "@/lib/hooks/useChatTranscript";
import { useHeldQuery } from "@/lib/hooks/useHeldQuery";
import {
  api,
  type AIModel,
  type Id,
  type ModelTraitsExecutionArgs,
  type PrOwnerRef,
  type StoredModelTraits,
} from "@eva/backend";
import type { ModelAccount } from "@vvedantb/ui";
import type { PreviewAnnotationTarget } from "@/lib/components/sandbox/annotationSend";
import type { ChatModelPicker } from "./ChatComposer";
import { isChatTurnExecuting } from "./chatBodyUtils";
import type {
  ChatEntityRef,
  SandboxChatOwnerDoc,
} from "./sandboxChatSurface";
import {
  sandboxAnnotationSender,
  sandboxChatKeys,
  type SandboxTurnPorts,
  type SandboxTurnSettings,
} from "./sandboxChatTurn";

export interface SandboxChatBinding {
  entity: ChatEntityRef | undefined;
  chatPending: boolean;
  ownerLabel: "session" | "task" | "project";
  prOwner: PrOwnerRef;
  active: boolean;
  doc:
    | (SandboxChatOwnerDoc & { title: string; sandboxBranch?: string })
    | null
    | undefined;
  intendedBranch?: string;
  model: AIModel;
  modelPending: boolean;
  setModel: (model: AIModel) => void;
  modelOptions: ChatModelPicker["modelOptions"];
  displayTraits: NonNullable<ChatModelPicker["displayTraits"]>;
  executionTraits: ModelTraitsExecutionArgs;
  onTraitsChange: (partial: Partial<StoredModelTraits>) => void;
  providerAccountId: Id<"userProviderAccounts"> | null | undefined;
  accounts: ReadonlyArray<ModelAccount>;
  resolveAccountId: (
    id: string | null,
  ) => Id<"userProviderAccounts"> | undefined;
  switchProviderAccount: (id: Id<"userProviderAccounts"> | null) => Promise<void>;
  isSwitchingAccount: boolean;
  ports: SandboxTurnPorts;
  cancel: () => Promise<null>;
}

export function sandboxTurnSettings(
  binding: SandboxChatBinding,
): SandboxTurnSettings {
  return {
    model: binding.model,
    effortLevel: binding.displayTraits.effortLevel,
    executionTraits: binding.executionTraits,
    providerAccountId: binding.resolveAccountId(
      binding.providerAccountId ?? null,
    ),
  };
}

export function newSessionSettings(binding: SandboxChatBinding) {
  return {
    model: binding.model,
    ...binding.executionTraits,
    reasoningLevel: binding.displayTraits.effortLevel,
    thinkingEnabled: binding.displayTraits.thinkingEnabled,
    use1mContext: binding.displayTraits.use1mContext,
    fastMode: binding.displayTraits.fastMode,
    providerAccountId:
      binding.resolveAccountId(binding.providerAccountId ?? null) ?? null,
  };
}

export function useSandboxChatTranscript(binding: SandboxChatBinding) {
  const { parentId } = sandboxChatKeys(binding.entity);
  const live = binding.active ? parentId : undefined;
  const status = useHeldQuery(
    api.turns.getChatStatus,
    live ? { entityId: live } : "skip",
  );
  const messages = useChatTranscript(live ?? "skip");
  const isExecuting = isChatTurnExecuting({ status, messages });
  return { messages, isExecuting };
}

export function useSandboxAnnotationSend(
  binding: SandboxChatBinding,
  repoId: Id<"githubRepos">,
): PreviewAnnotationTarget {
  const { isExecuting } = useSandboxChatTranscript(binding);
  return {
    submit: sandboxAnnotationSender(
      binding.ports,
      sandboxTurnSettings(binding),
      isExecuting,
    ),
    chatId: binding.entity?.chatId,
    repoId,
    isExecuting,
  };
}
