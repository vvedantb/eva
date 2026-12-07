import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { AIModel, ModelTraitsExecutionArgs } from "../validators";
import { modelTraitsExecutionFields } from "../_validators/aiModels";
import {
  sessionChatPersistenceId,
  sessionChatPersistenceIdValidator,
} from "../_sessionChats/helpers";
import { SESSION_TOOLS } from "./sessionPrompt";
import { sessionAccountHolder } from "../_projects/projectAccount";

/** Arguments of `prewarmSessionDaemon`. */
export const chatDaemonPrewarmArgsFields = {
  sandboxId: v.string(),
  chatId: v.id("sessionChats"),
  repoId: v.id("githubRepos"),
  userId: v.id("users"),
  model: v.optional(v.string()),
  ...modelTraitsExecutionFields,
  allowedTools: v.optional(v.string()),
  providerAccountId: v.optional(v.id("userProviderAccounts")),
  credentialOwnerUserId: v.optional(v.id("users")),
  sessionPersistenceId: v.optional(sessionChatPersistenceIdValidator),
};

/** The `pendingTurn` a chat's warm daemon claims through claimPendingTurn. */
export function buildDaemonPendingTurn(turn: {
  prompt: string;
  turnId: Id<"turns">;
  model: AIModel;
  attachmentStorageIds?: Id<"_storage">[];
}): NonNullable<Doc<"sessionChats">["pendingTurn"]> {
  return {
    prompt: turn.prompt,
    requestedAt: Date.now(),
    turnId: turn.turnId,
    attachmentStorageIds: turn.attachmentStorageIds,
    model: turn.model,
    interactionMode: "default",
  };
}

/**
 * Boots the chat's daemon now, so it is warm when its staged turn becomes
 * claimable, instead of after the workflow's validate and bookkeeping steps
 * (~7s on a new session). Pass the same traits the workflow forwards to its own
 * prewarm: a different opts signature kills this daemon. No-op until the
 * session has a sandbox.
 */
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

/** Arguments for `prewarmSessionDaemon`, shared by the scheduled and in-process launches. */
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
