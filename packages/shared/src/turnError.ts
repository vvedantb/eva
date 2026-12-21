import { getAIModelProvider, type Doc } from "@eva/backend";

export function stripErrorPrefix(content: string): string {
  const trimmed = content.trim();
  const prefix = /^error:\s*/i.exec(trimmed);
  return prefix === null ? trimmed : trimmed.slice(prefix[0].length);
}

export function hasInlineRetry(errorType: Doc<"messages">["errorType"]): boolean {
  return errorType !== undefined && errorType !== "rate_limit";
}

export function turnErrorTitle({
  errorType,
  turnModel,
  messageModel,
  providerLabel,
}: {
  errorType: Doc<"messages">["errorType"];
  turnModel: string | undefined;
  messageModel: string | undefined;
  providerLabel: (provider: string) => string;
}): string | null {
  if (errorType === "generic") return "This turn failed";
  if (errorType !== "rate_limit") return null;
  const model = turnModel ?? messageModel;
  if (model === undefined) return "Usage limit reached";
  return `${providerLabel(getAIModelProvider(model))} usage limit reached`;
}
