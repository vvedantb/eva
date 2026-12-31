import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import {
  notePreviewStartupFailure,
  requestProjectPreviewSync,
} from "../_projects/preview";
import {
  internalAction,
  internalMutation,
  internalQuery,
  type DatabaseReader,
  type MutationCtx,
} from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import {
  assertTaskNotArchived,
  authMutation,
  getSessionWithAccess,
} from "../functions";
import { workflow } from "../workflowManager";
import { chatDaemonPrewarmArgs } from "./daemonTurn";
import { chatDaemonPrewarmArgsFields } from "./daemonPrewarmArgs";
import { normalizeAIModel } from "../validators";
import { resolveSessionBaseBranch } from "./baseBranch";
import { seedSandboxStartupActivity } from "../_sandbox/startupActivity";
import { markAllRunningExited } from "../backgroundProcesses";
import {
  clearStreamingActivity,
  readStreamingActivity,
  finalizeCancelledAssistantMessage,
} from "../streaming";
import { releaseAllSteers } from "../_chat/steerClaim";
import { detachPendingQuestions } from "../pendingQuestions";
import { clearPreviewToolCallsForParent } from "../_previewToolCalls/calls";
import { chatAgents, saveChatAgents, settleOrphanedBackgroundAgents } from "./backgroundAgents";
import {
  ensureMainChat,
  findMainChat,
  sessionChatStreamingEntityId,
} from "../_sessionChats/helpers";
import {
  scheduleDrainAfterStopSettles,
  STUCK_STOPPING_RECOVER_MS,
} from "../_sandbox/stopRecovery";
import {
  stopAlertText,
  stopPostsDivider,
  stopReasonValidator,
  type StopReason,
} from "../_sandbox/stopReason";
import { hasOpenChatTurn } from "../_chat/turnProjection";
import { touchUserActivity } from "../_sandbox/activity";
import { sandboxStartupEntityId } from "@eva/shared";
import {
  canRequestSandboxStart,
  discardUntrackedSandbox,
  isCurrentSandboxStartAttempt,
  isSupersededStart,
  nextSandboxStartAttempt,
  ownsSandboxStop,
  scheduleStuckStartExpiry,
  shouldApplySandboxStartFailure,
} from "../_sandbox/transitions";
import { waitsForBuild } from "../computerSnapshots";
import { saysComputerOffline } from "../_computers/offline";
import { COMPUTER_OFFLINE_MS } from "@eva/shared/computerProtocol";
import { isEvaOwnedBranch } from "@eva/shared/branchPublish";
import { buildSessionBranchName } from "../_git/branchNames";
import { errorMessage } from "@vvedantb/server";
import { isProjectSession, isStandaloneWork, asWorkSession } from "./record";
import {
  isPreviewSandboxAllowed,
  previewSandboxNotAllowedError,
} from "../_agentTasks/previewGate";

const SANDBOX_ERROR_MAX_LENGTH = 200;
const VERCEL_PROJECT_PAUSED = /The project (\S+) is paused/;

export function toUserFacingSandboxError(raw: string): string {
  const pausedProject = VERCEL_PROJECT_PAUSED.exec(raw)?.[1];
  if (pausedProject !== undefined) {
    return `Vercel project ${pausedProject} is paused. Unpause it in Vercel, then try again.`;
  }
  const cleaned = (raw.split("\n")[0] ?? "")
    .replace(/\[Request ID:[^\]]*\]/g, "")
    .replace(/\[CONVEX[^\]]*\]/g, "")
    .replace(/^(Uncaught\s+)?[A-Za-z]*Error:\s*/, "")
    .replace(/^([a-z]+[A-Z][A-Za-z.]*:\s+)+/, "")
    .replace(/\s+at\s+\S+\s*\(.*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length === 0) return "The sandbox did not start.";
  return cleaned.length > SANDBOX_ERROR_MAX_LENGTH
    ? `${cleaned.slice(0, SANDBOX_ERROR_MAX_LENGTH - 1).trimEnd()}…`
    : cleaned;
}

export const startSandbox = authMutation({
  args: {
    sessionId: v.id("sessions"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await getSessionWithAccess(
      ctx.db,
      args.sessionId,
      ctx.userId,
    );
    await assertTaskNotArchived(ctx.db, session);
    const blocked = await previewBlockedError(ctx.db, session);
    if (blocked) throw blocked;
    await requestSessionSandboxStart(ctx, session);
    return null;
  },
});

async function previewBlockedError(
  db: DatabaseReader,
  session: Doc<"sessions">,
): Promise<Error | null> {
  if (session.sandboxId !== undefined) return null;
  if (!isProjectSession(session)) return null;
  const work = asWorkSession(session);
  if (!work || (await isPreviewSandboxAllowed(db, work))) return null;
  return previewSandboxNotAllowedError(work);
}

export async function requestSessionSandboxStart(
  ctx: MutationCtx,
  session: Doc<"sessions">,
): Promise<void> {
  if (await previewBlockedError(ctx.db, session)) {
    console.log(
      `[sessions] startSandbox skipped sessionId=${session._id}: its owner cannot preview yet`,
    );
    return;
  }
  if (!canRequestSandboxStart(session.status)) {
    console.log(
      `[sessions] startSandbox skipped sessionId=${session._id} status=${session.status}`,
    );
    return;
  }
  const repo = await ctx.db.get(session.repoId);
  if (!repo) throw new Error("Repository not found");
  const branchName = session.branchName || buildSessionBranchName(session._id);
  const baseBranch = resolveSessionBaseBranch(session, repo);
  const startAttempt = nextSandboxStartAttempt(session.sandboxStartAttempt);
  await ctx.db.patch(session._id, {
    status: "starting",
    sandboxStartAttempt: startAttempt,
    sandboxError: undefined,
    updatedAt: Date.now(),
  });
  await seedSandboxStartupActivity(
    ctx,
    sandboxStartupEntityId({ kind: "session", sessionId: session._id }),
  );
  const reusableSandboxId = session.sandboxId;
  console.log(
    `[sessions] startSandbox sessionId=${session._id} existingSandboxId=${session.sandboxId ?? "none"} sandboxId=${reusableSandboxId ?? "none"}`,
  );
  const startArgs = {
    sessionId: session._id,
    existingSandboxId: session.sandboxId,
    installationId: repo.installationId,
    repoOwner: repo.owner,
    repoName: repo.name,
    branchName,
    baseBranch,
    repoId: session.repoId,
    hasLinkedRepos: (session.linkedRepoCount ?? 0) > 0,
    startAttempt,
  };
  await scheduleStuckStartExpiry(ctx, session._id, startAttempt);
  if (reusableSandboxId && !startArgs.hasLinkedRepos) {
    await ctx.scheduler.runAfter(
      0,
      internal.sandbox.startSessionSandbox,
      startArgs,
    );
  } else {
    await workflow.start(
      ctx,
      internal.sessionWorkflow.sessionSandboxStartupWorkflow,
      { ...startArgs, onComputer: session.computerId !== undefined },
    );
  }
}

/**
 * User-confirmed recovery for the rewritten-branch publish refusal: replaces
 * origin/<branch> with the sandbox's local branch. Fire-and-forget — the
 * scheduled action posts the outcome into the session chat as a system alert.
 *
 * `sessionRepoId` selects one of a multi-repo session's linked clones instead
 * of the primary — the recovery banner renders one row per diverged repo, and
 * each row recovers only its own branch.
 */
export const forcePushBranch = authMutation({
  args: {
    sessionId: v.id("sessions"),
    sessionRepoId: v.optional(v.id("sessionRepos")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await getSessionWithAccess(
      ctx.db,
      args.sessionId,
      ctx.userId,
    );
    if (session.status !== "active" || !session.sandboxId) {
      throw new Error("Start the sandbox before force-pushing");
    }
    let linkedRepo: Doc<"sessionRepos"> | null = null;
    if (args.sessionRepoId !== undefined) {
      linkedRepo = await ctx.db.get(args.sessionRepoId);
      if (!linkedRepo || linkedRepo.sessionId !== args.sessionId) {
        throw new Error("Linked repository not found for this session");
      }
    }
    const branchName = linkedRepo ? linkedRepo.branchName : session.branchName;
    if (!branchName) {
      throw new Error("Session has no branch to publish");
    }
    if (!isEvaOwnedBranch(branchName)) {
      throw new Error(
        `Refusing to force-push non-session branch ${branchName}`,
      );
    }
    const repo = await ctx.db.get(session.repoId);
    if (!repo) throw new Error("Repository not found");
    await ctx.scheduler.runAfter(0, internal.sandbox.performForcePushBranch, {
      sessionId: args.sessionId,
      sandboxId: session.sandboxId,
      repoId: session.repoId,
      repoOwner: repo.owner,
      repoName: repo.name,
      branchName,
      ...(args.sessionRepoId !== undefined
        ? { sessionRepoId: args.sessionRepoId }
        : {}),
    });
    return null;
  },
});

export async function requestSessionSandboxStop(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  options: { stopReason?: StopReason } = {},
): Promise<void> {
  const session = await ctx.db.get(sessionId);
  if (!session) return;
  const { stopReason } = options;

  const chat = await findMainChat(ctx.db, sessionId);
  if (chat) {
    await detachPendingQuestions(
      ctx.db,
      sessionChatStreamingEntityId(chat._id),
    );
    await clearPreviewToolCallsForParent(ctx.db, chat._id);
  }

  if (session.status === "stopping") {
    if (session.sandboxId) {
      await scheduleFinalizeStop(ctx, {
        sessionId,
        sandboxId: session.sandboxId,
        repoId: session.repoId,
        stopReason,
        startAttempt: session.sandboxStartAttempt ?? 0,
      });
    } else {
      await ctx.db.patch(sessionId, {
        status: "closed",
        updatedAt: Date.now(),
      });
    }
    return;
  }

  if (session.sandboxId) {
    await scheduleFinalizeStop(ctx, {
      sessionId,
      sandboxId: session.sandboxId,
      repoId: session.repoId,
      stopReason,
      startAttempt: session.sandboxStartAttempt ?? 0,
    });
  } else {
    await ctx.db.patch(sessionId, {
      ptySessionId: undefined,
      status: "closed",
      updatedAt: Date.now(),
    });
    return;
  }

  await clearStreamingActivity(
    ctx,
    sandboxStartupEntityId({ kind: "session", sessionId }),
  );

  if (chat?.syntheticTurnMessageId) {
    const streamingEntityId = sessionChatStreamingEntityId(chat._id);
    const syntheticMessage = await ctx.db.get(chat.syntheticTurnMessageId);
    if (syntheticMessage && syntheticMessage.finishedAt === undefined) {
      const streaming = await readStreamingActivity(ctx, streamingEntityId);
      await finalizeCancelledAssistantMessage(ctx, syntheticMessage, streaming);
    }
    await clearStreamingActivity(ctx, streamingEntityId);
    await ctx.db.patch(chat._id, { syntheticTurnMessageId: undefined });
  }

  await ctx.db.patch(sessionId, {
    ptySessionId: undefined,
    status: "stopping",
    syntheticTurnMessageId: undefined,
    updatedAt: Date.now(),
  });
}

export const stopSandbox = authMutation({
  args: { sessionId: v.id("sessions") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await getSessionWithAccess(ctx.db, args.sessionId, ctx.userId);
    await requestSessionSandboxStop(ctx, args.sessionId);
    return null;
  },
});

/** Parks a fork's source. Refused while a turn is open, so a fork never stops a running agent. */
export const parkForkSource = internalMutation({
  args: { sessionId: v.id("sessions") },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (await hasOpenChatTurn(ctx.db, args.sessionId)) {
      throw new ConvexError("Wait for the current turn to finish, then fork.");
    }
    await requestSessionSandboxStop(ctx, args.sessionId);
    return null;
  },
});

export async function scheduleFinalizeStop(
  ctx: MutationCtx,
  args: {
    sessionId: Id<"sessions">;
    sandboxId: string;
    repoId: Id<"githubRepos">;
    stopReason?: StopReason;
    startAttempt: number;
  },
): Promise<void> {
  await ctx.scheduler.runAfter(
    0,
    internal._sessions.sandbox.finalizeStopSandbox,
    args,
  );
  await ctx.scheduler.runAfter(
    STUCK_STOPPING_RECOVER_MS,
    internal._sessions.sandbox.recoverStuckStopping,
    {
      sessionId: args.sessionId,
      stopReason: args.stopReason,
      startAttempt: args.startAttempt,
    },
  );
}

export const finalizeStopSandbox = internalAction({
  args: {
    sessionId: v.id("sessions"),
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
    stopReason: stopReasonValidator,
    startAttempt: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    let stopError: string | undefined;
    try {
      await ctx.runAction(internal.sandbox.stopSandbox, {
        sandboxId: args.sandboxId,
        repoId: args.repoId,
        guard: {
          kind: "session_stop",
          sessionId: args.sessionId,
          startAttempt: args.startAttempt,
        },
      });
    } catch (err) {
      stopError = errorMessage(err);
    }
    await ctx.runMutation(internal._sessions.sandbox.markSandboxClosed, {
      sessionId: args.sessionId,
      error: stopError,
      stopReason: args.stopReason,
      startAttempt: args.startAttempt,
    });
    return null;
  },
});

export const recoverStuckStopping = internalMutation({
  args: {
    sessionId: v.id("sessions"),
    stopReason: stopReasonValidator,
    startAttempt: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session?.sandboxId || !ownsSandboxStop(session, args.startAttempt)) {
      return null;
    }
    await ctx.scheduler.runAfter(
      0,
      internal._sessions.sandbox.finalizeStopSandbox,
      {
        sessionId: args.sessionId,
        sandboxId: session.sandboxId,
        repoId: session.repoId,
        stopReason: args.stopReason,
        startAttempt: args.startAttempt,
      },
    );
    return null;
  },
});

export const markSandboxClosed = internalMutation({
  args: {
    sessionId: v.id("sessions"),
    error: v.optional(v.string()),
    stopReason: stopReasonValidator,
    startAttempt: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session) return null;
    if (!ownsSandboxStop(session, args.startAttempt)) return null;
    const markedDone = session.archive !== undefined && isStandaloneWork(session);
    if (!markedDone) {
      await scheduleDrainAfterStopSettles(ctx, args.sessionId);
    }
    const mainChat = await ensureMainChat(ctx, session);
    if (args.error) {
      await ctx.db.insert("messages", {
        parentId: mainChat._id,
        role: "assistant",
        content: "Failed to stop sandbox",
        timestamp: Date.now(),
        isSystemAlert: true,
        errorDetail: args.error,
      });
      await ctx.db.patch(args.sessionId, {
        status: "active",
        sandboxError: undefined,
        updatedAt: Date.now(),
      });
      return null;
    }
    if (stopPostsDivider(args.stopReason)) {
      await ctx.db.insert("messages", {
        parentId: mainChat._id,
        role: "assistant",
        content: stopAlertText(args.stopReason),
        timestamp: Date.now(),
        isSystemAlert: true,
      });
    }
    await releaseAllSteers(ctx, mainChat._id);
    await markAllRunningExited(ctx.db, args.sessionId);
    await ctx.db.patch(args.sessionId, {
      status: "closed",
      updatedAt: Date.now(),
    });
    return null;
  },
});

export const sandboxReady = internalMutation({
  args: {
    sessionId: v.id("sessions"),
    sandboxId: v.string(),

    branchName: v.string(),
    isNew: v.boolean(),
    usedSnapshot: v.optional(v.boolean()),
    devPort: v.optional(v.number()),
    devCommand: v.optional(v.string()),
    markSetupPending: v.optional(v.boolean()),
    markServicesPending: v.optional(v.boolean()),
    resumeFellBack: v.optional(v.boolean()),
    startAttempt: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session) return null;
    if (
      !isCurrentSandboxStartAttempt(
        session.sandboxStartAttempt,
        args.startAttempt,
      )
    ) {
      console.log(
        `[sessions] sandboxReady ignored stale attempt ${args.startAttempt} (current ${session.sandboxStartAttempt}) sessionId=${args.sessionId}`,
      );
      await discardUntrackedSandbox(ctx, {
        sandboxId: args.sandboxId,
        trackedSandboxId: session.sandboxId,
        repoId: session.repoId,
        isNew: args.isNew,
      });
      return null;
    }
    if (session.status === "stopping" || session.status === "closed") {
      console.log(
        `[sessions] sandboxReady ignored sessionId=${args.sessionId} status=${session.status} sandboxId=${args.sandboxId}`,
      );
      if (args.startAttempt !== undefined) {
        await discardUntrackedSandbox(ctx, {
          sandboxId: args.sandboxId,
          trackedSandboxId: session.sandboxId,
          repoId: session.repoId,
          isNew: args.isNew,
        });
      }
      return null;
    }
    const alreadyActive =
      session.status === "active" && session.sandboxId === args.sandboxId;
    const mainChat = await ensureMainChat(ctx, session);
    if (!alreadyActive) {
      await markAllRunningExited(ctx.db, args.sessionId);
      const settledAgents = settleOrphanedBackgroundAgents(
        await chatAgents(ctx.db, mainChat),
        Date.now(),
      );
      if (settledAgents) {
        await saveChatAgents(ctx.db, mainChat, settledAgents);
      }
      const content = args.resumeFellBack
        ? "Previous sandbox expired — started a fresh one. Uncommitted changes from the old sandbox are gone."
        : args.isNew
          ? "Sandbox started"
          : "Sandbox reconnected";
      await ctx.db.insert("messages", {
        parentId: mainChat._id,
        role: "assistant",
        content,
        timestamp: Date.now(),
        isSystemAlert: true,
      });
    }
    await ctx.db.patch(args.sessionId, {
      updatedAt: Date.now(),
      sandboxId: args.sandboxId,
      branchName: args.branchName,
      status: "active",
      sandboxError: undefined,
      ...(args.devPort !== undefined ? { devPort: args.devPort } : {}),
      ...(args.devCommand !== undefined ? { devCommand: args.devCommand } : {}),
      ...(args.markSetupPending ? { sandboxSetupPending: true } : {}),
      sandboxServicesPending: args.markServicesPending ? true : undefined,
    });
    if (session.previewOf !== undefined && !args.markServicesPending) {
      await requestProjectPreviewSync(ctx, session.previewOf, { mode: "pull" });
    }
    await touchUserActivity(
      ctx,
      { kind: "session", entityId: String(args.sessionId) },
      { source: "start" },
    );
    await ctx.scheduler.runAfter(
      0,
      internal._queues.helpers.drainQueueQuietly,
      {
        parentId: args.sessionId,
      },
    );
    return null;
  },
});

const STAGED_CHAT_SCAN_LIMIT = 50;

export const stagedChatDaemonPrewarms = internalQuery({
  args: { sessionId: v.id("sessions") },
  returns: v.array(v.object(chatDaemonPrewarmArgsFields)),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    const sandboxId = session?.sandboxId;
    if (!session || !sandboxId) return [];
    const chats = await ctx.db
      .query("sessionChats")
      .withIndex("by_session", (q) => q.eq("sessionId", args.sessionId))
      .take(STAGED_CHAT_SCAN_LIMIT);
    return chats.flatMap((chat) => {
      const daemonLaunch = chat.pendingTurn?.daemonLaunch;
      if (!daemonLaunch) return [];
      return [
        chatDaemonPrewarmArgs(
          sandboxId,
          session,
          chat,
          normalizeAIModel(chat.pendingTurn?.model),
          daemonLaunch,
        ),
      ];
    });
  },
});

const startScopedArgs = {
  sessionId: v.id("sessions"),
  startAttempt: v.optional(v.number()),
};

async function currentStartSession(
  ctx: MutationCtx,
  args: { sessionId: Id<"sessions">; startAttempt?: number },
): Promise<Doc<"sessions"> | null> {
  const session = await ctx.db.get(args.sessionId);
  return session &&
    isCurrentSandboxStartAttempt(session.sandboxStartAttempt, args.startAttempt)
    ? session
    : null;
}

export const clearSandboxSetupPending = internalMutation({
  args: startScopedArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await currentStartSession(ctx, args);
    if (session?.sandboxSetupPending !== true) return null;
    await ctx.db.patch(args.sessionId, { sandboxSetupPending: undefined });
    return null;
  },
});

export const clearSandboxServicesPending = internalMutation({
  args: startScopedArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await currentStartSession(ctx, args);
    if (session?.sandboxServicesPending !== true) return null;
    await ctx.db.patch(args.sessionId, { sandboxServicesPending: undefined });
    return null;
  },
});

async function endStart(
  ctx: MutationCtx,
  args: { sessionId: Id<"sessions">; error: string; startAttempt?: number },
): Promise<void> {
  const session = await ctx.db.get(args.sessionId);
  if (!session) return;
  if (
    !isCurrentSandboxStartAttempt(
      session.sandboxStartAttempt,
      args.startAttempt,
    )
  ) {
    console.log(
      `[sessions] sandboxError ignored stale attempt ${args.startAttempt} (current ${session.sandboxStartAttempt}) sessionId=${args.sessionId}`,
    );
    return;
  }
  if (!shouldApplySandboxStartFailure(session.status)) {
    console.log(
      `[sessions] sandboxError ignored sessionId=${args.sessionId} status=${session.status}: ${args.error}`,
    );
    if (session.sandboxSetupPending || session.sandboxServicesPending) {
      await ctx.db.patch(args.sessionId, {
        sandboxSetupPending: undefined,
        sandboxServicesPending: undefined,
      });
    }
    return;
  }
  await markAllRunningExited(ctx.db, args.sessionId);
  const mainChat = await ensureMainChat(ctx, session);
  if (session.computerId !== undefined && saysComputerOffline(args.error)) {
    await ctx.scheduler.runAfter(COMPUTER_OFFLINE_MS, internal.computers.startAfterBreak, {
      sessionId: session._id,
    });
  } else {
    await ctx.db.insert("messages", {
      parentId: mainChat._id,
      role: "assistant",
      content: "Failed to start sandbox",
      timestamp: Date.now(),
      isSystemAlert: true,
      errorDetail: args.error,
    });
  }
  await ctx.db.patch(args.sessionId, {
    status: "closed",
    sandboxError: toUserFacingSandboxError(args.error),
    updatedAt: Date.now(),
  });
  if (session.watchedByAve !== undefined) {
    await ctx.scheduler.runAfter(
      0,
      internal.orchestratorNotify.notifyOrchestratorOfChild,
      {
        child: { kind: "session", sessionId: args.sessionId },
        status: "sandbox failed to start",
      },
    );
  }
}

/**
 * Ends a start that failed or ran out of time. A session that is already up
 * stays up, but the setup it still waits for is over: the pending flags would
 * otherwise hold back its turns and preview repairs until the next start.
 */
export const sandboxError = internalMutation({
  args: {
    sessionId: v.id("sessions"),
    error: v.string(),
    startAttempt: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await endStart(ctx, args);
    return null;
  },
});

/**
 * After its wait for the computer's first snapshot, a start gets its full time again,
 * as a new attempt. Null when the chat was stopped or started again in the meantime.
 */
export const renewStart = internalMutation({
  args: { sessionId: v.id("sessions"), startAttempt: v.number() },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, { sessionId, startAttempt }) => {
    const session = await ctx.db.get(sessionId);
    if (
      session?.status !== "starting" ||
      isSupersededStart(session.sandboxStartAttempt, startAttempt)
    ) {
      return null;
    }
    const renewed = nextSandboxStartAttempt(startAttempt);
    await ctx.db.patch(sessionId, { sandboxStartAttempt: renewed });
    await scheduleStuckStartExpiry(ctx, sessionId, renewed);
    return renewed;
  },
});

/** Ends a start that takes too long. The wait for the computer's first snapshot does not count. */
export const expireStuckStart = internalMutation({
  args: { sessionId: v.id("sessions"), startAttempt: v.number() },
  returns: v.null(),
  handler: async (ctx, { sessionId, startAttempt }) => {
    const session = await ctx.db.get(sessionId);
    if (!session || isSupersededStart(session.sandboxStartAttempt, startAttempt)) return null;
    if (await waitsForBuild(ctx, session)) {
      await scheduleStuckStartExpiry(ctx, sessionId, startAttempt);
      return null;
    }
    const error = "Sandbox start timed out. Press Start to retry.";
    await endStart(ctx, { sessionId, startAttempt, error });
    return null;
  },
});

export const sandboxStartupWarning = internalMutation({
  args: { ...startScopedArgs, error: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await currentStartSession(ctx, args);
    if (session?.status !== "active") return null;
    if (session.previewOf !== undefined) {
      await notePreviewStartupFailure(ctx, session.previewOf, args.error);
    }
    const isBranchCheckoutFailure =
      /\.(checkoutSessionBranch|checkoutBranch):/.test(args.error);
    const mainChat = await ensureMainChat(ctx, session);
    await ctx.db.insert("messages", {
      parentId: mainChat._id,
      role: "assistant",
      content: isBranchCheckoutFailure
        ? "Session branch could not be created — the session is running on its base branch. Eva will recover the branch when it publishes your changes."
        : "Sandbox startup unfinished — session left running. Some services may still be starting.",
      timestamp: Date.now(),
      isSystemAlert: true,
      alertTone: "warning",
      errorDetail: args.error,
    });
    return null;
  },
});
