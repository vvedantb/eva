import {
  findAIModelOption,
  getModelTraits,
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
  runTraits?: Doc<"messages">["runTraits"];
  credentialAccountId?: string;
  credentialSourceLabel?: string;
};

type Account = { id: string | undefined; label: string };
type Picks = {
  model: AIModel;
  level: ReasoningLevel | undefined;
  traits: Doc<"messages">["runTraits"];
  account: Account | undefined;
};

/** One status line; `pii` when it names a person. */
export type ChatSwitchLine = { text: string; pii: boolean };

/**
 * The status lines above each message that changed the model, reasoning level,
 * Fast, 1M context, thinking or AI account since the message a person sent
 * before it, by message id. A provider switch has none: the stored "Handed off
 * from" alert is its status line. Rows no person typed are skipped, so the next
 * person's message carries the change. A row stores no level when it ran at the
 * model's default (`buildTraitsExecutionPayload`) or the model has none, so each
 * level is resolved against its own model.
 */
export function findChatSwitchLines(messages: ReadonlyArray<SentMessage>): Map<string, ChatSwitchLine[]> {
  const lines = new Map<string, ChatSwitchLine[]>();
  let previous: Picks | undefined;
  for (const message of messages) {
    if (message.role !== "user" || message.isSystemAlert || message.model === undefined) continue;
    if (isSystemSentMessage(message)) continue;
    const next: Picks = {
      model: findAIModelOption(message.model).id,
      level: resolveTraitsForDisplay(message.model, { effortLevel: message.reasoningLevel }).effortLevel,
      traits: message.runTraits,
      account: accountOf(message, previous?.account),
    };
    const changes = previous ? switchLines(previous, next) : [];
    if (changes.length > 0) lines.set(message._id, changes);
    previous = next;
  }
  return lines;
}

function switchLines(from: Picks, to: Picks): ChatSwitchLine[] {
  if (findAIModelOption(from.model).provider !== findAIModelOption(to.model).provider) return [];
  const texts = [modelLine(from, to), ...toggleLines(from, to)].filter((text) => text !== undefined);
  const lines = texts.map((text) => ({ text, pii: false }));
  const account = accountLine(from.account, to.account);
  return account ? [...lines, { text: account, pii: true }] : lines;
}

function modelLine(from: Picks, to: Picks): string | undefined {
  const levels =
    from.level !== undefined && to.level !== undefined && from.level !== to.level
      ? { from: getReasoningLevelLabel(from.level), to: getReasoningLevelLabel(to.level) }
      : undefined;
  if (from.model === to.model) {
    return levels && `Reasoning changed from ${levels.from} to ${levels.to}`;
  }
  const fromLabel = findAIModelOption(from.model).label;
  const toLabel = findAIModelOption(to.model).label;
  return levels
    ? `Model changed from ${fromLabel} ${levels.from} to ${toLabel} ${levels.to}`
    : `Model changed from ${fromLabel} to ${toLabel}`;
}

const TOGGLES = [
  { key: "fastMode", trait: "fastMode", label: "Fast mode" },
  { key: "use1mContext", trait: "contextWindow1m", label: "1M context" },
  { key: "thinkingEnabled", trait: "thinkingToggle", label: "Thinking" },
] as const;

/** Only for a toggle both models offer: losing it with a model change is not a switch. */
function toggleLines(from: Picks, to: Picks): string[] {
  const before = from.traits;
  const after = to.traits;
  if (!before || !after) return [];
  const fromModel = getModelTraits(from.model);
  const toModel = getModelTraits(to.model);
  return TOGGLES.filter(
    ({ key, trait }) => fromModel[trait] && toModel[trait] && before[key] !== after[key],
  ).map(({ key, label }) => `${label} turned ${after[key] ? "on" : "off"}`);
}

/** Older rows name the account without its id: the same name keeps the id already seen. */
function accountOf(message: SentMessage, previous: Account | undefined): Account | undefined {
  const label = message.credentialSourceLabel;
  if (!label) return previous;
  const seen = previous?.label === label ? previous.id : undefined;
  return { id: message.credentialAccountId ?? seen, label };
}

/** The label is the account owner's first name, so two accounts of one person share it. */
function accountLine(from: Account | undefined, to: Account | undefined): string | undefined {
  if (!from || !to) return undefined;
  const same = from.id !== undefined && to.id !== undefined ? from.id === to.id : from.label === to.label;
  if (same) return undefined;
  return from.label === to.label
    ? `Switched to another of ${to.label}'s AI accounts`
    : `AI account changed from ${from.label} to ${to.label}`;
}
