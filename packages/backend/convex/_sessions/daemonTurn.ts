import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { AIModel, ModelTraitsExecutionArgs } from "../validators";
import { sessionChatPersistenceId } from "../_sessionChats/helpers";
import { SESSION_TOOLS } from "./sessionPrompt";
import type { HeldContext } from "./coordinatorContext";
import { sessionAccountHolder } from "../_projects/projectAccount";

export function buildDaemonPendingTurn(turn: {
  prompt: string;
  turnId: Id<"turns">;
  model: AIModel;
  attachmentStorageIds?: Id<"_storage">[];
  coordinatorContext?: HeldContext;
  awaitingBranch: boolean;
}): NonNullable<Doc<"sessionChats">["pendingTurn"]> {
  return {
    prompt: turn.prompt,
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
    userId: Id<"users">;
    model: AIModel;
    launchTraits: ModelTraitsExecutionArgs;
    providerAccountId?: Id<"userProviderAccounts">;
  },
): Promise<void> {
  const { session, chat } = params;
  const daemonLaunch = {
    userId: params.userId,
    ...params.launchTraits,
    providerAccountId: params.providerAccountId,
    credentialOwnerUserId: await sessionAccountHolder(
      ctx.db,
      session,
      params.providerAccountId,
    ),
  };
  const staged = await ctx.db.get(chat._id);
  if (staged?.pendingTurn) {
    await ctx.db.patch(chat._id, {
      pendingTurn: { ...staged.pendingTurn, daemonLaunch },
    });
  }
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
