import {
  findAIModelOption,
  getReasoningLevelLabel,
  resolveTraitsForDisplay,
  type AIModel,
  type Doc,
  type ReasoningLevel,
} from "@eva/backend";
import { isSystemSentMessage, type ChatUserAttribution } from "./teammateMessages";

type SentMessage = ChatUserAttribution & {
  _id: string;
  model?: Doc<"messages">["model"];
  reasoningLevel?: Doc<"messages">["reasoningLevel"];
};

type Picks = { model: AIModel; level: ReasoningLevel | undefined };

/**
 * The status line above each message that switched the model or reasoning
 * level since the message a person sent before it, by message id. It names
 * only what changed. A provider switch has none: the stored "Handed off from"
 * alert is its status line. Rows no person typed are skipped, so the next
 * person's message carries the switch. A row stores no level when it ran at
 * the model's default (`buildTraitsExecutionPayload`) or the model has none,
 * so each level is resolved against its own model.
 */
export function findModelSwitchLines(messages: ReadonlyArray<SentMessage>): Map<string, string> {
  const lines = new Map<string, string>();
  let previous: Picks | undefined;
  for (const message of messages) {
    if (message.role !== "user" || message.isSystemAlert || message.model === undefined) continue;
    if (isSystemSentMessage(message)) continue;
    const next: Picks = {
      model: findAIModelOption(message.model).id,
      level: resolveTraitsForDisplay(message.model, { effortLevel: message.reasoningLevel }).effortLevel,
    };
    const line = previous && modelSwitchLine(previous, next);
    if (line) lines.set(message._id, line);
    previous = next;
  }
  return lines;
}

function modelSwitchLine(from: Picks, to: Picks): string | undefined {
  const fromOption = findAIModelOption(from.model);
  const toOption = findAIModelOption(to.model);
  if (fromOption.provider !== toOption.provider) return undefined;
  const levels =
    from.level !== undefined && to.level !== undefined && from.level !== to.level
      ? { from: getReasoningLevelLabel(from.level), to: getReasoningLevelLabel(to.level) }
      : undefined;
  if (from.model === to.model) {
    return levels && `Reasoning changed from ${levels.from} to ${levels.to}`;
  }
  return levels
    ? `Model changed from ${fromOption.label} ${levels.from} to ${toOption.label} ${levels.to}`
    : `Model changed from ${fromOption.label} to ${toOption.label}`;
}
