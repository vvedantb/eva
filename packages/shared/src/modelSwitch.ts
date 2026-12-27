import {
  findAIModelOption,
  getReasoningLevelLabel,
  resolveTraitsForDisplay,
  type AIModel,
  type AIProvider,
  type Doc,
  type ReasoningLevel,
} from "@eva/backend";
import { isSystemSentMessage, type ChatUserAttribution } from "./teammateMessages";
import { modelDisplayLabel } from "./usageLimitRecovery";

type SentMessage = ChatUserAttribution & {
  _id: string;
  model?: Doc<"messages">["model"];
  reasoningLevel?: Doc<"messages">["reasoningLevel"];
};

type ProviderLabel = (provider: AIProvider) => string;
type Picks = { model: AIModel; level: ReasoningLevel | undefined };

/**
 * The note under each message that switched the model or reasoning level since
 * the message a person sent before it, by message id: "Opus → Sonnet",
 * "Medium → High" or "Opus High → Sonnet Medium". It names only what changed.
 * Rows no person typed show as system lines without a note, so they are
 * skipped and the next person's message carries the switch. A row stores no
 * level when it ran at the model's default (`buildTraitsExecutionPayload`) or
 * the model has none, so each level is resolved against its own model.
 */
export function findModelSwitchLabels(
  messages: ReadonlyArray<SentMessage>,
  providerLabel: ProviderLabel,
): Map<string, string> {
  const labels = new Map<string, string>();
  let previous: Picks | undefined;
  for (const message of messages) {
    if (message.role !== "user" || message.isSystemAlert || message.model === undefined) continue;
    if (isSystemSentMessage(message)) continue;
    const next: Picks = {
      model: findAIModelOption(message.model).id,
      level: resolveTraitsForDisplay(message.model, { effortLevel: message.reasoningLevel }).effortLevel,
    };
    const label = previous && modelSwitchLabel(previous, next, providerLabel);
    if (label) labels.set(message._id, label);
    previous = next;
  }
  return labels;
}

function modelSwitchLabel(from: Picks, to: Picks, providerLabel: ProviderLabel): string | undefined {
  const modelChanged = from.model !== to.model;
  const levelChanged = from.level !== undefined && to.level !== undefined && from.level !== to.level;
  if (!modelChanged && !levelChanged) return undefined;

  const providerChanged = findAIModelOption(from.model).provider !== findAIModelOption(to.model).provider;
  const describe = ({ model, level }: Picks) => {
    const { provider, label } = findAIModelOption(model);
    const name = providerChanged ? modelDisplayLabel(provider, providerLabel(provider), label) : label;
    return [modelChanged ? name : undefined, levelChanged && level ? getReasoningLevelLabel(level) : undefined]
      .filter((part) => part !== undefined)
      .join(" ");
  };
  return `${describe(from)} → ${describe(to)}`;
}
