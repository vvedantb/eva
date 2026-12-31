import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { AIModel } from "../validators";
import { sessionChatPersistenceId } from "../_sessionChats/helpers";
import { SESSION_TOOLS } from "./sessionPrompt";
import type { HeldContext } from "./coordinatorContext";

/** The lease owns the prompt until close, so lost replies can replay it verbatim. */
export async function readDaemonPrompt(
  db: DatabaseReader,
  turn: Doc<"turns">,
  inline: string | undefined,
): Promise<string> {
  if (inline !== undefined) return inline;
  const body = turn.daemonPromptId ? await db.get(turn.daemonPromptId) : null;
  if (!body) throw new Error("Missing staged daemon prompt");
  return body.prompt;
}

export async function restageDaemonPrompt(
  ctx: MutationCtx,
  turn: Doc<"turns">,
  prompt: string,
): Promise<void> {
  if (turn.daemonPromptId) {
    await ctx.db.replace(turn.daemonPromptId, { prompt });
    return;
  }
  const daemonPromptId = await ctx.db.insert("daemonTurnPrompts", { prompt });
  await ctx.db.patch(turn._id, { daemonPromptId });
}

export function buildDaemonPendingTurn(turn: {
  daemonLaunch: DaemonLaunch;
  turnId: Id<"turns">;
  model: AIModel;
  attachmentStorageIds?: Id<"_storage">[];
  coordinatorContext?: HeldContext;
  awaitingBranch: boolean;
}): NonNullable<Doc<"sessionChats">["pendingTurn"]> {
  return {
    daemonLaunch: turn.daemonLaunch,
    requestedAt: Date.now(),
    turnId: turn.turnId,
    attachmentStorageIds: turn.attachmentStorageIds,
    model: turn.model,
    interactionMode: "default",
    coordinatorContext: turn.coordinatorContext,
    ...(turn.awaitingBranch ? { awaitingBranch: true } : {}),
  };
}

export async function scheduleChatDaemonPrewarm(
  ctx: MutationCtx,
  params: {
    session: Doc<"sessions">;
    chat: Doc<"sessionChats">;
    model: AIModel;
    daemonLaunch: DaemonLaunch;
  },
): Promise<void> {
  const { session, chat, daemonLaunch } = params;
  if (!session.sandboxId) return;
  await ctx.scheduler.runAfter(
    0,
    internal.sandbox.prewarmSessionDaemon,
    chatDaemonPrewarmArgs(
      session.sandboxId,
      session,
      chat,
      params.model,
      daemonLaunch,
    ),
  );
}

type DaemonLaunch = NonNullable<
  NonNullable<Doc<"sessionChats">["pendingTurn"]>["daemonLaunch"]
>;

export function chatDaemonPrewarmArgs(
  sandboxId: string,
  session: Doc<"sessions">,
  chat: Doc<"sessionChats">,
  model: AIModel,
  daemonLaunch: DaemonLaunch,
) {
  return {
    sandboxId,
    chatId: chat._id,
    repoId: session.repoId,
    model,
    ...daemonLaunch,
    allowedTools: SESSION_TOOLS,
    sessionPersistenceId: sessionChatPersistenceId(chat),
  };
}

/** Stops the chat's callback runner. A runner launched after this call is spared. */
export async function scheduleChatRunnerKill(
  ctx: MutationCtx,
  { chat, session }: { chat: Doc<"sessionChats">; session: Doc<"sessions"> },
): Promise<void> {
  if (!session.sandboxId) return;
  await ctx.scheduler.runAfter(0, internal.sandbox.killEntityRunner, {
    sandboxId: session.sandboxId,
    repoId: session.repoId,
    entityIdField: "chatId",
    entityId: String(chat._id),
    launchedBefore: Date.now(),
  });
}
