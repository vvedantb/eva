import { toolErrorResult, toolJsonResult } from "@vvedantb/server";
import { z } from "zod";
import {
  MESSAGE_REACTION_KEYS,
  type MessageReactionKey,
} from "@eva/shared/messageReactions";
import { defineTool, type EvaTool } from "../mcp/registry";

export type ReactToMessageOutcome =
  | { status: "saved"; messageId: string }
  | { status: "refused"; reason: string };

export function reactToMessageTool(
  run: (input: {
    reaction: MessageReactionKey;
    messageId?: string;
    on: boolean;
  }) => Promise<ReactToMessageOutcome>,
): EvaTool {
  return defineTool({
    name: "react_to_message",
    description: `React to a person's message in this chat with an emoji. It shows under their message as yours. With no messageId it reacts to the message you are answering now.

A reaction does not replace an answer: still reply when the person needs information or a result.`,
    mutating: true,
    alwaysLoad: true,
    input: {
      reaction: z
        .enum(MESSAGE_REACTION_KEYS)
        .describe(
          '"thumbs_up" 👍 you agree. "check" ✅ yes, or done. "cross" ❌ no. "heart" ❤️ thanks. "tada" 🎉 good news. "eyes" 👀 you are looking into it.',
        ),
      messageId: z
        .string()
        .optional()
        .describe("Another message of a person in this chat."),
      remove: z
        .boolean()
        .optional()
        .describe("Take your reaction off again."),
    },
    handler: async ({ reaction, messageId, remove }) => {
      const outcome = await run({
        reaction,
        ...(messageId !== undefined ? { messageId } : {}),
        on: remove !== true,
      });
      return outcome.status === "refused"
        ? toolErrorResult(outcome.reason)
        : toolJsonResult(outcome);
    },
  });
}
