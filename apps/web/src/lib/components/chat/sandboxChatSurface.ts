import type {
  AgentGoal,
  AIModel,
  BackgroundAgentEntry,
  Id,
} from "@eva/backend";
import type { ModelAccount } from "@vvedantb/ui";
import type { ChatBodyMessage, ChatBodyQueuedMessage } from "./chatBodyUtils";

export type ChatEntityRef = {
  kind: "session";
  sessionId: Id<"sessions">;
  chatId: Id<"sessionChats">;
};

interface UsageLimitRecoveryInputs {
  messages: ReadonlyArray<ChatBodyMessage>;
  queuedMessages: ReadonlyArray<ChatBodyQueuedMessage>;
  accounts: ReadonlyArray<ModelAccount>;
  resolveAccountId: (
    id: string | null,
  ) => Id<"userProviderAccounts"> | undefined;
  currentAccountId: Id<"userProviderAccounts"> | null | undefined;
  onSwitchAccount: (id: Id<"userProviderAccounts"> | null) => Promise<void>;
  isSandboxActive: boolean;
}

export interface SandboxChatSurface {
  entity: ChatEntityRef | undefined;
  repoId: Id<"githubRepos">;
  model: AIModel;
  isExecuting: boolean;
  isReadOnly: boolean;
  backgroundAgents: BackgroundAgentEntry[] | undefined;
  usageLimitRecovery: UsageLimitRecoveryInputs | undefined;
  goal: AgentGoal | undefined;
  sendCommand: ((command: string) => Promise<void>) | undefined;
}

export interface SandboxChatOwnerDoc {
  backgroundAgents?: BackgroundAgentEntry[];
  providerAccountId?: Id<"userProviderAccounts">;
  goal?: AgentGoal;
}

export function buildSandboxChatSurface({
  entity,
  repoId,
  model,
  isExecuting,
  isReadOnly = false,
  doc,
  canSwitchAccount,
  messages,
  queuedMessages,
  accounts,
  resolveAccountId,
  switchProviderAccount,
  isSandboxActive,
  sendCommand,
}: {
  entity: ChatEntityRef | undefined;
  repoId: Id<"githubRepos">;
  model: AIModel;
  isExecuting: boolean;
  isReadOnly?: boolean;
  doc: SandboxChatOwnerDoc | null | undefined;
  canSwitchAccount: boolean;
  messages: UsageLimitRecoveryInputs["messages"] | undefined;
  queuedMessages: UsageLimitRecoveryInputs["queuedMessages"] | undefined;
  accounts: UsageLimitRecoveryInputs["accounts"];
  resolveAccountId: UsageLimitRecoveryInputs["resolveAccountId"];
  switchProviderAccount: UsageLimitRecoveryInputs["onSwitchAccount"];
  isSandboxActive: boolean;
  sendCommand: SandboxChatSurface["sendCommand"];
}): SandboxChatSurface {
  return {
    entity,
    repoId,
    model,
    isExecuting,
    isReadOnly,
    backgroundAgents: doc?.backgroundAgents,
    usageLimitRecovery:
      canSwitchAccount && doc
        ? {
            messages: messages ?? [],
            queuedMessages: queuedMessages ?? [],
            accounts,
            resolveAccountId,
            currentAccountId: doc.providerAccountId ?? null,
            onSwitchAccount: switchProviderAccount,
            isSandboxActive,
          }
        : undefined,
    goal: doc?.goal,
    sendCommand,
  };
}

export function startSandboxHandler(
  isSandboxActive: boolean,
  isSandboxToggling: boolean,
  onSandboxToggle: ((action: "start" | "stop") => void) | undefined,
): (() => void) | undefined {
  return !isSandboxActive && !isSandboxToggling && onSandboxToggle
    ? () => onSandboxToggle("start")
    : undefined;
}
