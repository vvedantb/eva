export const SANDBOX_CHAT_COPY = {
  startingTitle: "Waking Eva up…",
  stoppingTitle: "Putting Eva to sleep…",
  asleepTitle: "Eva is asleep",
  asleepDescription: "Eva's sandbox is asleep.",
  asleepPlaceholder: "Send a message to wake Eva up…",
  usageLimitPlaceholder: "Usage limit reached — messages send after the reset…",
  asleepDisabledReason: "Wake Eva up to send",
  wakeAction: "Wake up Eva",
  switchingAccountPlaceholder: "Switching Claude account…",
  activePlaceholder: "Ask Eva anything... / for skills · @ to mention · # for data",
  activeDescription:
    "Type / for skills, @ to mention, # for data, or drop files to attach.",
} as const;

export function sandboxChatEmptyState({
  isSandboxActive,
  isSandboxStopping = false,
  isSandboxToggling,
  activeTitle,
}: {
  isSandboxActive: boolean;
  isSandboxStopping?: boolean;
  isSandboxToggling: boolean;
  activeTitle: string;
}): { title: string; description: string } {
  if (isSandboxActive) {
    return { title: activeTitle, description: SANDBOX_CHAT_COPY.activeDescription };
  }
  if (isSandboxStopping) return { title: SANDBOX_CHAT_COPY.stoppingTitle, description: "" };
  if (isSandboxToggling) return { title: SANDBOX_CHAT_COPY.startingTitle, description: "" };
  return { title: SANDBOX_CHAT_COPY.asleepTitle, description: SANDBOX_CHAT_COPY.asleepDescription };
}

export function sandboxComposerState({
  isSandboxActive,
  isSwitchingAccount,
  isExecuting,
  isUsageLimitHeld,
}: {
  isSandboxActive: boolean;
  isSwitchingAccount: boolean;
  isExecuting: boolean;
  isUsageLimitHeld: boolean;
}): {
  isInputDisabled: boolean;
  queuesSends: boolean;
  placeholder: string;
  disabledReason: string;
} {
  const isAsleep = !isSandboxActive && !isExecuting;
  const isHeld = isUsageLimitHeld && !isExecuting;
  return {
    isInputDisabled: isSwitchingAccount,
    queuesSends: isAsleep || isHeld,
    placeholder: isSwitchingAccount
      ? SANDBOX_CHAT_COPY.switchingAccountPlaceholder
      : isHeld
        ? SANDBOX_CHAT_COPY.usageLimitPlaceholder
        : isAsleep
          ? SANDBOX_CHAT_COPY.asleepPlaceholder
          : SANDBOX_CHAT_COPY.activePlaceholder,
    disabledReason: SANDBOX_CHAT_COPY.switchingAccountPlaceholder,
  };
}
