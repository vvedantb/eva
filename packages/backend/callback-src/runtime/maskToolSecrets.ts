import type { HookCallback } from "@anthropic-ai/claude-agent-sdk";
import { redactSecrets } from "@eva/shared/redactSecrets";

/** Masks secrets in a command's output before the model reads it, keeping the output's shape. */
export const maskToolSecrets: HookCallback = async (input) => {
  if (input.hook_event_name !== "PostToolUse") return {};
  const original = JSON.stringify(input.tool_response) ?? "null";
  const masked = JSON.stringify(
    JSON.parse(original, (_key, value) =>
      typeof value === "string" ? redactSecrets(value) : value,
    ),
  );
  return masked === original
    ? {}
    : {
        hookSpecificOutput: {
          hookEventName: "PostToolUse",
          updatedToolOutput: JSON.parse(masked),
        },
      };
};
