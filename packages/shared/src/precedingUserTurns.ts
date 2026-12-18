export function buildPrecedingUserTurns<
  T extends { _id: string; role: string; isSystemAlert?: boolean },
>(messages: ReadonlyArray<T>): Map<string, T> {
  const byAssistantId = new Map<string, T>();
  let previous: T | undefined;
  for (const message of messages) {
    if (message.isSystemAlert) continue;
    if (message.role === "assistant" && previous?.role === "user") {
      byAssistantId.set(message._id, previous);
    }
    previous = message;
  }
  return byAssistantId;
}
