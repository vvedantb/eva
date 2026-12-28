const CONTINUES = "This chat continues when the computer is on and Docker runs.";

export function computerOfflineMessage(name: string): string {
  return `${name} is offline. ${CONTINUES}`;
}

/** Whether a start failed only because the chat's computer was away. The chat then waits for it. */
export function saysComputerOffline(error: string): boolean {
  return error.includes(CONTINUES);
}
