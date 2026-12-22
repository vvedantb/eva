import { getAIModelProvider } from "../_validators/aiModels";

const BARE_CLAUDE_COMMANDS = new Set(["goal"]);

const LEADING_COMMAND = /^\/([a-z][a-z0-9-]*)(?=\s|$)/;

export function bareHarnessCommandPrompt(
  message: string,
  model: string,
): string | null {
  if (getAIModelProvider(model) !== "claude") return null;
  const trimmed = message.trim();
  const name = LEADING_COMMAND.exec(trimmed)?.[1];
  return name !== undefined && BARE_CLAUDE_COMMANDS.has(name) ? trimmed : null;
}
