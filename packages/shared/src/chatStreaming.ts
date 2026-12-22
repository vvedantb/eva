export function chatStreamingEntityId(chatId: string): string {
  return String(chatId);
}

export function findStreamingTargetMessage<
  M extends {
    role: string;
    content: string;
    isSystemAlert?: boolean;
    finishedAt?: number;
  },
>(messages: ReadonlyArray<M>): M | undefined {
  return messages.find(
    (message) =>
      message.role === "assistant" &&
      message.isSystemAlert !== true &&
      !message.content &&
      message.finishedAt === undefined,
  );
}
