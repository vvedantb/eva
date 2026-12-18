import type { Doc } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { newestChatRows } from "../_messages/taskEvents";

export const STALL_ALERT_TEXT =
  "Turn stalled: the agent process in the sandbox stopped responding.";

export function isStallAlert(message: {
  role: string;
  content?: string;
  isSystemAlert?: boolean;
}): boolean {
  return (
    message.role === "assistant" && message.content === STALL_ALERT_TEXT
  );
}

/**
 * What the agent receives when a stalled turn that already did some work is
 * resumed. The Claude transcript and the working tree survive the stall, so
 * the agent picks up from them instead of starting the prompt again.
 */
export const STALL_CONTINUE_PROMPT =
  "Your last turn stalled: the sandbox stopped responding, most likely because it ran out of memory. Check git status and your last steps, then continue where you stopped. Do not repeat finished steps. Avoid memory-heavy commands: type-check one package at a time and never start a second dev server.";

function shouldRetryStall(input: {
  sandboxStopped: boolean;
  hasActiveWorkflow: boolean;
  stallAlertsAfterLastUser: number;
  lastUserContent: string | undefined;
}): boolean {
  if (input.sandboxStopped) return false;
  if (input.hasActiveWorkflow) return false;
  if (input.stallAlertsAfterLastUser !== 1) return false;
  if (input.lastUserContent === undefined || input.lastUserContent.length === 0)
    return false;
  return true;
}

/** Walk newest-first messages until the last user row. */
export function countStallAlertsAfterLastUser(
  messages: Array<{
    role: string;
    content?: string;
    activityLog?: string;
    isSystemAlert?: boolean;
  }>,
): {
  stallAlertsAfterLastUser: number;
  lastUserContent: string | undefined;
  hadOutput: boolean;
} {
  let stallAlertsAfterLastUser = 0;
  let hadOutput = false;
  for (const message of messages) {
    if (message.role === "user") {
      return {
        stallAlertsAfterLastUser,
        lastUserContent:
          typeof message.content === "string" ? message.content : undefined,
        hadOutput,
      };
    }
    if (isStallAlert(message)) {
      stallAlertsAfterLastUser += 1;
      continue;
    }
    if (message.role === "assistant") {
      const content =
        typeof message.content === "string" ? message.content : "";
      const activityLog =
        typeof message.activityLog === "string" ? message.activityLog : "";
      if (content.length > 0 || activityLog.length > 0) {
        hadOutput = true;
      }
    }
  }
  return {
    stallAlertsAfterLastUser,
    lastUserContent: undefined,
    hadOutput,
  };
}

/**
 * The prompt for the one automatic retry of a stalled turn, or null when the
 * stall must stay failed. A stall with no output replays the user's prompt;
 * one that already worked resumes the same conversation with
 * `STALL_CONTINUE_PROMPT`. The retry adds no user row, so a second stall of
 * the same prompt counts two alerts and stays failed.
 */
export function stallRetryPrompt(
  messages: Parameters<typeof countStallAlertsAfterLastUser>[0],
  params: { sandboxStopped: boolean; hasActiveWorkflow: boolean },
): { prompt: string; resumes: boolean } | null {
  const counted = countStallAlertsAfterLastUser(messages);
  if (
    !shouldRetryStall({
      ...params,
      stallAlertsAfterLastUser: counted.stallAlertsAfterLastUser,
      lastUserContent: counted.lastUserContent,
    }) ||
    counted.lastUserContent === undefined
  ) {
    return null;
  }
  return counted.hadOutput
    ? { prompt: STALL_CONTINUE_PROMPT, resumes: true }
    : { prompt: counted.lastUserContent, resumes: false };
}

/** {@link stallRetryPrompt} over the chat's newest rows. */
export async function loadStallRetryPrompt(
  db: DatabaseReader,
  params: {
    parentId: Doc<"messages">["parentId"];
    sandboxStopped: boolean;
    hasActiveWorkflow: boolean;
  },
): Promise<{ prompt: string; resumes: boolean } | null> {
  return stallRetryPrompt(await newestChatRows(db, params.parentId, 20), {
    sandboxStopped: params.sandboxStopped,
    hasActiveWorkflow: params.hasActiveWorkflow,
  });
}

/** True when a turn's error is the stall alert. */
export function isStallError(error: string | undefined): boolean {
  return error === STALL_ALERT_TEXT;
}
