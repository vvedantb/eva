import { wakeMessageLines } from "@eva/shared";
import { TURN_CONTINUE_PROMPT } from "@eva/shared/agentTurnLimits";
import type { Doc } from "../_generated/dataModel";

export function turnPromptKind(prompt: string | undefined): Doc<"turns">["promptKind"] {
  if (prompt === TURN_CONTINUE_PROMPT) return "continue";
  if (prompt !== undefined && wakeMessageLines(prompt) !== null) return "wake";
  return undefined;
}

export function storedPromptKind(turn: Doc<"turns"> | null | undefined) {
  return turn?.promptKind ?? turnPromptKind(turn?.prompt);
}
