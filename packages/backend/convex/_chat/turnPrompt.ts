import { wakeMessageLines } from "@eva/shared";
import { TURN_CONTINUE_PROMPT } from "@eva/shared/agentTurnLimits";
import type { Doc } from "../_generated/dataModel";
import { bareHarnessCommandPrompt } from "../_mentions/bareHarnessCommand";

export function turnPromptKind(
  prompt: string | undefined,
  model: Doc<"turns">["model"],
): Doc<"turns">["promptKind"] {
  if (prompt === TURN_CONTINUE_PROMPT) return "continue";
  if (prompt !== undefined && wakeMessageLines(prompt) !== null) return "wake";
  if (prompt !== undefined && bareHarnessCommandPrompt(prompt, model) !== null) return "command";
  return undefined;
}

export function storedPromptKind(turn: Doc<"turns"> | null | undefined) {
  return turn ? (turn.promptKind ?? turnPromptKind(turn.prompt, turn.model)) : undefined;
}
