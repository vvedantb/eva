import { findAIModelOption, getReasoningLevelLabel } from "@eva/backend";
import { formatMessageMeta } from "@eva/shared/dayLabel";
import { MessageActionsBar, MessageMeta } from "@vvedantb/native-ui/ai";
import { ProviderIcon } from "@vvedantb/native-ui/brand";
import { View } from "react-native";

export type Sentiment = "positive" | "negative";

/** The model that wrote an Eva turn, its reasoning level, and the account it ran on. */
export type TurnModel = { model: string; reasoningLevel?: string; credentialSourceLabel?: string };

export function MessageDetails({
  at,
  finishedAt,
  turn,
}: {
  at: number;
  finishedAt?: number;
  turn?: { model?: string; reasoningLevel?: string; credentialSourceLabel?: string };
}) {
  return (
    <MessageActionsBar className="gap-1.5">
      {turn?.model ? <ModelIcon {...turn} model={turn.model} /> : null}
      <MessageMeta>{formatMessageMeta(at, finishedAt)}</MessageMeta>
    </MessageActionsBar>
  );
}

export function ModelIcon({
  model,
  reasoningLevel,
  credentialSourceLabel,
  size = 12,
}: {
  model: string;
  reasoningLevel?: string;
  credentialSourceLabel?: string;
  size?: 12 | 14;
}) {
  const option = findAIModelOption(model);
  const title = [option.label, reasoningLevel ? getReasoningLevelLabel(reasoningLevel) : undefined, credentialSourceLabel]
    .filter(Boolean)
    .join(" · ");
  return (
    <View className="size-4 shrink-0 items-center justify-center">
      <ProviderIcon provider={option.provider} size={size} title={title} />
    </View>
  );
}
