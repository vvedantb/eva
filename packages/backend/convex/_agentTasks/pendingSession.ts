import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { isPendingSession } from "@eva/shared/quickTaskSessionPage";
import type { TurnSettings } from "../_sessions/execution";
import { loadWorkSession } from "../_sessions/record";
import { cancelTaskRunSchedule } from "./runState";
import { taskHasRun } from "./runSummary";
import { runChatPrompt, startTaskRunTurn } from "./taskRunTurn";

/**
 * Starts a session that still waits to run, with its saved prompt and files
 * plus the message just sent. Returns false for any other session: the
 * message then goes to the chat as usual.
 */
export async function startPendingSession(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  message: {
    userId: Id<"users">;
    content: string;
    displayContent?: string;
    settings: TurnSettings;
    sentViaOrchestrator?: boolean;
  },
): Promise<boolean> {
  const session = await loadWorkSession(ctx.db, sessionId);
  if (!session) return false;
  if (!isPendingSession(session, await taskHasRun(ctx.db, sessionId))) {
    return false;
  }
  await cancelTaskRunSchedule(ctx, sessionId);
  const prompt = runChatPrompt({
    task: session,
    mode: "implementation",
    isFirstRun: true,
    note: undefined,
  });
  await startTaskRunTurn(ctx, session, {
    userId: message.userId,
    note: message.content,
    displayContent: `${prompt}\n\n${message.displayContent ?? message.content}`,
    settings: message.settings,
    attachmentStorageIds: message.settings.attachmentStorageIds,
    sentViaOrchestrator: message.sentViaOrchestrator,
  });
  return true;
}
