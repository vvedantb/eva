import { findAIModelOption, getReasoningLevelLabel } from "@eva/backend";
import { formatMessageMeta } from "@eva/shared/dayLabel";
import { MessageActionsBar, MessageMeta } from "@vvedantb/native-ui/ai";
import { ProviderIcon } from "@vvedantb/native-ui/brand";
import { View } from "react-native";

export type Sentiment = "positive" | "negative";

/**
 * A message's details, as the web footer: the provider mark of the turn's
 * model on an agent reply, then the clock ("10:21 PM · 1m" for a finished
 * reply). On the phone it sits off the right edge of the row and shows when
 * the person swipes the transcript left (`SwipeDetailsRow`). The web footer's
 * actions (copy, copy link, fork, thumbs) are in the message's hold menu
 * (`MessageHoldMenu`, user choice).
 */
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

/**
 * The provider mark (12, or the queue row's 14) in a 16 box, as the web
 * `MessageModelIcon`. Its accessible name is the web tooltip's model, effort
 * and account, without the provider prefix the web adds to the model
 * (`formatModelDisplayLabel`).
 */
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
