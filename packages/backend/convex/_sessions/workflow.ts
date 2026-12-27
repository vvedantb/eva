import { storeActivity } from "../_messages/activityLog";
import { deploymentTarget, POLL_INTERVAL_MS, startDeploymentPoll } from "../_deployment/poll";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import {
  applySteerAcks,
  drainSteers,
  steerClaimArgs,
  releaseRequestedSteers,
} from "../_chat/steerClaim";
import { v, type ObjectType } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import { internal } from "../_generated/api";
import { defineEvent } from "@convex-dev/workflow";
import type { WorkflowCtx } from "@convex-dev/workflow";
import { toWorkflowId, workflow } from "../workflowManager";
import { ensureSandboxStartedSteps } from "../_sandbox_runtime/resumeSandboxSteps";
import {
  prepareLinkedRepoSteps,
  publishLinkedRepoSteps,
} from "./linkedRepoSteps";
import {
  authMutation,
  scopedListQuery,
  hasSessionAccess,
  hasSessionChatAccess,
} from "../functions";
import {
  aiModelValidator,
  DEFAULT_AI_MODEL,
  reasoningLevelValidator,
  workflowCompleteValidator,
  normalizeAIModel,
  sessionStatusValidator,
  turnCheckpointArgs,
  turnLeaseFenceArgs,
  usesChatDaemon,
  daemonClaimResultValidator,
} from "../validators";
import { resolveSessionBaseBranch } from "./baseBranch";
import { parseFirstJsonValue } from "../_shared/llmJson";
import { recordCompletionLog } from "../_agentJobs/completion";
import {
  drainSessionChatQueues,
  scheduleQueueDrainAfterBackgroundAgents,
} from "../_queues/helpers";
import { z } from "zod";
import {
  formatDelayedPublishFailureError,
  PUBLISH_FAILURE_ALERT_TITLE,
} from "./resultTarget";
import {
  applyChatTurnResult,
  insertAssistantPlaceholderIfNeeded,
  syntheticTurnCompletionPatch,
  turnCheckpointPatch,
  type AssistantTurnResultPatch,
} from "../_chat/chatResult";
import { splitCoordinatorTurnReply } from "../_projects/replyParts";
import { storedPromptKind } from "../_chat/turnPrompt";
import { SILENT_REPLY, wakeTurnReply } from "@eva/shared";
import { resolveStorageUrls } from "../_chat/storageUrls";
import { buildSessionPrompt, SESSION_TOOLS } from "./sessionPrompt";
import { buildSessionBranchName } from "../_git/branchNames";
import {
  isPendingTurnLive,
  isTurnClaimed,
  isUnclaimedOpenTurn,
} from "./pendingTurnRecovery";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { notifyThreadAnswer } from "../_mentions/notifyChatMentions";
import {
  clearStreamingActivity,
  readStreamingActivity,
  finalizeCancelledAssistantMessage,
} from "../streaming";
import {
  backgroundAgentEntryValidator,
  coordinatorContextValidator,
  type LastClaim,
} from "../_validators/tableFields";
import { chatAgents, largeRoster, mergeBackgroundAgents, saveChatAgents } from "./backgroundAgents";
import { deliveredContext } from "./coordinatorContext";
import { readDaemonPrompt, restageDaemonPrompt } from "./daemonTurn";
import { agentGoalArg, agentGoalPatch } from "../_chat/agentGoal";
import { isDaemonClaimPaused } from "../_chat/daemonClaimPause";
import { findPrimaryPullRequest } from "../_pullRequests/store";
import {
  advanceTurn,
  askerInPerson,
  claimStagedTurn,
  closeTurn,
  findLatestTurn,
  findOpenTurn,
  runningLeaseTurn,
  isSupersededChatResult,
  leaseSyntheticTurn,
  openSessionChatTurn,
  resolveCompletionTurn,
} from "../_chat/turnStore";
import { openTurnWorkflowId } from "../_chat/turnProjection";
import {
  daemonChatTargetArgs,
  ensureMainChat,
  getSessionChatOrThrow,
  loadSessionChat,
  resolveDaemonChatId,
  findMainChat,
  sessionChatPersistenceId,
  sessionChatPersistenceIdValidator,
  sessionChatStreamingEntityId,
} from "../_sessionChats/helpers";
import { errorMessage } from "@vvedantb/server";
import { settleSessionPrs } from "../_agentTasks/settle";
import { insertTurnFollowUp } from "../_messages/replies";
import { showLimitedAnswerInChat } from "../_messages/commentAnswers";
import {
  isReadOnlySandboxOwner,
  isStandaloneSession,
  sessionOwner,
} from "./owner";
import { newestChatRow, newestChatRows } from "../_messages/taskEvents";

export const sessionCompleteEvent = defineEvent({
  name: "sessionComplete",
  validator: workflowCompleteValidator,
});

const designResultSchema = z.object({
  summary: z.string().optional(),
  variations: z
    .array(
      z.object({
        label: z.string(),
        route: z.string().optional(),
        filePath: z.string().optional(),
      }),
    )
    .min(1),
});

function parseDesignResult(
  text: string | null,
): z.infer<typeof designResultSchema> | null {
  if (!text) return null;
  return parseFirstJsonValue(text, designResultSchema) ?? null;
}

async function finalizeOpenSyntheticTurn(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
  syntheticTurnMessageId: Id<"messages"> | undefined,
): Promise<void> {
  if (syntheticTurnMessageId === undefined) return;
  const syntheticMessage = await ctx.db.get(syntheticTurnMessageId);
  if (syntheticMessage && syntheticMessage.finishedAt === undefined) {
    const streaming = await readStreamingActivity(
      ctx,
      sessionChatStreamingEntityId(chatId),
    );
    await finalizeCancelledAssistantMessage(ctx, syntheticMessage, streaming);
  }
  await ctx.db.patch(chatId, { syntheticTurnMessageId: undefined });
}

const FIRST_COPY_POLL_MS = 30_000;

async function waitForFirstCopy(
  step: WorkflowCtx,
  start: { sessionId: Id<"sessions">; startAttempt: number },
): Promise<number | null> {
  let waits = await step.runMutation(internal.computerSnapshots.holdFirstChat, start);
  if (!waits) return start.startAttempt;
  while (waits) {
    waits = await step.runMutation(internal.computerSnapshots.holdFirstChat, start, {
      runAfter: FIRST_COPY_POLL_MS,
    });
  }
  return await step.runMutation(internal.sessions.renewStart, start);
}

export const sessionSandboxStartupWorkflow = workflow.define({
  args: {
    sessionId: v.id("sessions"),
    existingSandboxId: v.optional(v.string()),
    installationId: v.number(),
    repoOwner: v.string(),
    repoName: v.string(),
    branchName: v.string(),
    baseBranch: v.string(),
    repoId: v.id("githubRepos"),
    hasLinkedRepos: v.optional(v.boolean()),
    startAttempt: v.number(),
    onComputer: v.optional(v.boolean()),
  },
  handler: async (step, args): Promise<void> => {
    const startAttempt = args.onComputer
      ? await waitForFirstCopy(step, {
          sessionId: args.sessionId,
          startAttempt: args.startAttempt,
        })
      : args.startAttempt;
    if (startAttempt === null) return;
    await step.runAction(internal.sandbox.startSessionSandbox, {
      sessionId: args.sessionId,
      existingSandboxId: args.existingSandboxId,
      installationId: args.installationId,
      repoOwner: args.repoOwner,
      repoName: args.repoName,
      branchName: args.branchName,
      baseBranch: args.baseBranch,
      repoId: args.repoId,
      startAttempt,
      hasLinkedRepos: args.hasLinkedRepos,
    });

    if (args.hasLinkedRepos !== true) return;

    const session = await step.runQuery(internal.sessions.getInternal, {
      id: args.sessionId,
    });
    if (!session?.sandboxId) {
      return;
    }
    const sandboxId = session.sandboxId;

    await prepareLinkedRepoSteps(step, {
      sessionId: args.sessionId,
      sandboxId,
      repoId: args.repoId,
    });

    await step.runMutation(internal.sessions.clearSandboxSetupPending, {
      sessionId: args.sessionId,
      startAttempt,
    });
  },
});

const sessionExecuteArgs = {
  chatId: v.id("sessionChats"),
  message: v.optional(v.string()),
  model: aiModelValidator,
  reasoningLevel: v.optional(reasoningLevelValidator),
  thinkingEnabled: v.optional(v.boolean()),
  use1mContext: v.optional(v.boolean()),
  fastMode: v.optional(v.boolean()),
  providerAccountId: v.optional(v.id("userProviderAccounts")),
  credentialOwnerUserId: v.optional(v.id("users")),
  userId: v.id("users"),
  installationId: v.number(),
  turnId: v.id("turns"),
};

async function runSessionTurn(
  step: WorkflowCtx,
  args: ObjectType<typeof sessionExecuteArgs>,
): Promise<void> {
  await step.runMutation(internal.sessionWorkflow.addAssistantPlaceholder, {
    chatId: args.chatId,
  });
  const freshBranch = await step.runMutation(
    internal._agentTasks.reopen.reopenTaskOnTurnStart,
    { chatId: args.chatId },
  );

  const data = await step.runQuery(internal.sessionWorkflow.getSessionData, {
    chatId: args.chatId,
    message: args.message,
    model: args.model,
    userId: args.userId,
  });
  const sessionId = data.sessionId;
  const settleOwnerTask = async () => {
    if (!data.projectTask) return;
    await step.runMutation(internal._agentTasks.settle.settleTaskAfterTurn, {
      sessionId,
      workflowId: step.workflowId,
    });
  };

  let sandboxId: string | null = null;
  let validatedSandboxId: string | null = null;

  if (data.sandboxId) {
    let started: Awaited<ReturnType<typeof ensureSandboxStartedSteps>>;
    try {
      started = await ensureSandboxStartedSteps(step, {
        sandboxId: data.sandboxId,
        repoId: data.repoId,
        streamingEntityId: args.chatId,
        sandboxRunning: data.status === "active",
      });
    } catch (error) {
      await step.runMutation(internal.sessionWorkflow.saveResult, {
        chatId: args.chatId,
        turnId: args.turnId,
        success: false,
        result: null,
        error:
          error instanceof Error
            ? error.message
            : "Sandbox could not be restored from cold storage. Please retry.",
        activityLog: null,
      });
      await settleOwnerTask();
      return;
    }

    const thawId = started.thawId;
    if (thawId) {
      const validation = await step.runAction(
        internal.sandbox.validateSandbox,
        {
          sandboxId: thawId,
          repoId: data.repoId,
          skipDocker: data.sandboxSetupPending,
        },
        { retry: false },
      );
      validatedSandboxId = validation.healthy ? thawId : null;
    }
  }

  if (validatedSandboxId) {
    sandboxId = validatedSandboxId;
  } else {
    const prepared = await step.runAction(
      internal.sandbox.prepareSessionSandbox,
      {
        sessionId,
        existingSandboxId: data.sandboxId,
        installationId: args.installationId,
        repoOwner: data.repoOwner,
        repoName: data.repoName,
        branchName: data.branchName ?? buildSessionBranchName(sessionId),
        baseBranch: data.baseBranch,
        repoId: data.repoId,
        startDesktop: false,
      },
      { retry: { maxAttempts: 2, initialBackoffMs: 2000, base: 2 } },
    );
    sandboxId = prepared.sandboxId;

    await step.runMutation(internal.sessionWorkflow.updateSandboxId, {
      sessionId,
      sandboxId,
      branchName: data.branchName,
    });
    if ((data.linkedRepoCount ?? 0) > 0) {
      await prepareLinkedRepoSteps(step, {
        sessionId,
        sandboxId,
        repoId: data.repoId,
      });
    }
  }

  if (sandboxId === null) {
    throw new Error("sessionExecuteWorkflow: sandbox was not resolved");
  }
  if (freshBranch !== null) {
    await checkOutFreshTaskBranch(step, {
      sandboxId,
      installationId: args.installationId,
      repoOwner: data.repoOwner,
      repoName: data.repoName,
      repoId: data.repoId,
      baseBranch: data.baseBranch,
      branchName: freshBranch,
    });
  }

  await step.runMutation(internal.turns.markLaunching, {
    turnId: args.turnId,
    sandboxId,
  });
  await step.runAction(internal.sandbox.applyBranchPublishPolicy, {
    sandboxId,
    repoId: data.repoId,
    userId: args.userId,
    branchName: data.branchName ?? buildSessionBranchName(sessionId),
    readOnly: data.readOnlyGit,
  });
  await step.runMutation(internal.sessionWorkflow.clearSessionClosedStatus, {
    sessionId,
  });

  if (usesChatDaemon(data.model) && data.prompt !== undefined) {
    await step.runMutation(internal.sessionWorkflow.ensurePendingTurn, {
      chatId: args.chatId,
      prompt: data.prompt,
      attachmentStorageIds: data.attachmentStorageIds,
      model: args.model,
    });
  }

  if (usesChatDaemon(data.model)) {
    await step.runAction(internal.sandbox.prewarmSessionDaemon, {
      sandboxId,
      chatId: args.chatId,
      repoId: data.repoId,
      userId: args.userId,
      model: data.model,
      reasoningLevel: args.reasoningLevel,
      thinkingEnabled: args.thinkingEnabled,
      use1mContext: args.use1mContext,
      fastMode: args.fastMode,
      allowedTools: SESSION_TOOLS,
      providerAccountId: args.providerAccountId,
      credentialOwnerUserId: args.credentialOwnerUserId,
      sessionPersistenceId: data.sessionPersistenceId,
    });
  } else {
    try {
      if (data.prompt === undefined) throw new Error("Missing one-shot turn prompt");
      if (data.sandboxSetupPending) {
        await step.runAction(internal.sessionWorkflow.waitForSessionSetup, {
          sessionId,
        });
      }
      const turnLease = await step.runMutation(
        internal.turns.acquireOneShotLease,
        { turnId: args.turnId, sandboxId },
      );
      if (turnLease === null) {
        await step.runMutation(internal.sessionWorkflow.saveResult, {
          chatId: args.chatId,
          turnId: args.turnId,
          success: false,
          result: null,
          error: "The turn no longer owns this chat. Please retry.",
          activityLog: null,
        });
        await settleOwnerTask();
        return;
      }
      await step.runAction(internal.sandbox.launchOnExistingSandbox, {
        sandboxId,
        entityId: String(args.chatId),
        prompt: data.prompt,
        userId: args.userId,
        completionMutation: "sessionWorkflow:handleCompletion",
        entityIdField: "chatId",
        model: data.model,
        reasoningLevel: args.reasoningLevel,
        thinkingEnabled: args.thinkingEnabled,
        use1mContext: args.use1mContext,
        fastMode: args.fastMode,
        allowedTools: SESSION_TOOLS,
        repoId: data.repoId,
        streamingEntityId: String(args.chatId),
        sessionPersistenceId: data.sessionPersistenceId,
        providerAccountId: args.providerAccountId,
        credentialOwnerUserId: args.credentialOwnerUserId,
        attachmentStorageIds: data.attachmentStorageIds,
        turnId: turnLease.turnId,
        turnLeaseGeneration: turnLease.leaseGeneration,
      });
    } catch (error) {
      await step.runMutation(internal.sessionWorkflow.saveResult, {
        chatId: args.chatId,
        turnId: args.turnId,
        success: false,
        result: null,
        error:
          error instanceof Error
            ? error.message
            : "Failed to launch the agent on the sandbox. Please retry.",
        activityLog: null,
      });
      await settleOwnerTask();
      return;
    }
    await step.runMutation(internal.sessionWorkflow.recordDeliveredContext, {
      chatId: args.chatId,
      turnId: args.turnId,
      coordinatorContext: data.coordinatorContext,
    });
  }

  const result = await step.awaitEvent(sessionCompleteEvent);

  await step.runMutation(internal.sessionWorkflow.saveResult, {
    chatId: args.chatId,
    turnId: args.turnId,
    success: result.success,
    result: result.result,
    error: result.error,
    activityLog: result.activityLog,
    ...(result.stagedActivityId ? { stagedActivityId: result.stagedActivityId } : {}),
    model: args.model,
    pendingQuestion: result.pendingQuestion,
    beforeSha: result.beforeSha,
    afterSha: result.afterSha,
    beforeShas: result.beforeShas,
    afterShas: result.afterShas,
  });

  let pushSucceeded = false;
  let pushedCommits = false;
  let branchPublished = false;
  if (result.success && data.branchName && !data.readOnlyGit) {
    try {
      const pushResult = await step.runAction(
        internal.sandbox.pushSandboxBranch,
        {
          sandboxId,
          installationId: args.installationId,
          repoOwner: data.repoOwner,
          repoName: data.repoName,
          repoId: data.repoId,
          branchName: data.branchName,
        },
      );
      pushSucceeded = true;
      pushedCommits = pushResult.pushed;
      branchPublished = pushResult.published;
    } catch (error) {
      const publishError = formatDelayedPublishFailureError("session", error);
      console.error(
        `[sessionWorkflow] pushSandboxBranch failed chatId=${args.chatId}: ${errorMessage(error)}`,
      );
      await step.runMutation(internal.sessionWorkflow.saveResult, {
        chatId: args.chatId,
        turnId: args.turnId,
        success: false,
        result: result.result,
        error: publishError,
        activityLog: result.activityLog,
        pendingQuestion: result.pendingQuestion,
      });
    }
  }

  if (pushSucceeded) {
    await step.runMutation(
      internal.sessionWorkflow.scheduleSessionDeploymentTracking,
      {
        sessionId,
        installationId: args.installationId,
        repoOwner: data.repoOwner,
        repoName: data.repoName,
        repoId: data.repoId,
        branchName: data.branchName,
        deploymentProjectName: data.deploymentProjectName,
      },
    );

    const turnCommitted =
      result.afterSha !== undefined && result.afterSha !== result.beforeSha;
    if (
      data.projectTask &&
      (pushedCommits || (branchPublished && turnCommitted))
    ) {
      try {
        await step.runAction(internal.taskWorkflowActions.ensureTaskChatPr, {
          sessionId,
          branchName: data.branchName,
        });
      } catch (error) {
        const errorDetail = errorMessage(error);
        console.error(
          `[sessionWorkflow] ensureTaskChatPr failed sessionId=${sessionId}: ${errorDetail}`,
        );
        await step.runMutation(internal.sessionWorkflow.postSystemAlert, {
          chatId: args.chatId,
          content: "Failed to create task PR",
          errorDetail,
        });
      }
    }
    if (
      data.ownsPullRequests !== false &&
      (pushedCommits || (branchPublished && data.primaryPrUrl === undefined))
    ) {
      try {
        await step.runAction(internal.github.createDraftSessionPr, {
          sessionId,
        });
      } catch (error) {
        const errorDetail =
          errorMessage(error);
        console.error(
          `[sessionWorkflow] createDraftSessionPr failed sessionId=${sessionId}: ${errorDetail}`,
        );
        await step.runMutation(internal.sessionWorkflow.postSystemAlert, {
          chatId: args.chatId,
          content: "Failed to create draft PR",
          errorDetail,
        });
      }
    }
  }

  if (
    result.success &&
    (data.ownsPullRequests !== false || data.projectTask) &&
    (data.linkedRepoCount ?? 0) > 0
  ) {
    await publishLinkedRepoSteps(step, {
      sessionId,
      sandboxId,
      repoId: data.repoId,
      alert: { chatId: args.chatId },
    });
  }
  await settleOwnerTask();
}

/**
 * Anything `runSessionTurn` does not handle itself lands here. Without it the
 * workflow dies silently and its turn stays open, holding the queue.
 */
export const sessionExecuteWorkflow = workflow.define({
  args: sessionExecuteArgs,
  handler: async (step, args): Promise<void> => {
    try {
      await runSessionTurn(step, args);
    } catch (error) {
      console.error(
        `[sessionWorkflow] turn workflow crashed chatId=${args.chatId} turnId=${args.turnId}: ${errorMessage(error)}`,
      );
      await step.runMutation(internal.sessionWorkflow.failCrashedTurn, {
        chatId: args.chatId,
        turnId: args.turnId,
        workflowId: step.workflowId,
        error: errorMessage(error),
      });
    }
  },
});

async function checkOutFreshTaskBranch(
  step: WorkflowCtx,
  p: {
    sandboxId: string;
    installationId: number;
    repoOwner: string;
    repoName: string;
    repoId: Id<"githubRepos">;
    baseBranch: string;
    branchName: string;
  },
): Promise<void> {
  try {
    await step.runAction(internal.sandbox.fetchBaseBranch, {
      sandboxId: p.sandboxId,
      installationId: p.installationId,
      repoOwner: p.repoOwner,
      repoName: p.repoName,
      baseBranch: p.baseBranch,
      repoId: p.repoId,
    });
  } catch (error) {
    console.warn(
      `[sessionWorkflow] fetch base (${p.baseBranch}) before ${p.branchName} failed — using local refs: ${errorMessage(error)}`,
    );
  }
  await step.runAction(internal.sandbox.setupSandboxBranch, {
    sandboxId: p.sandboxId,
    branchName: p.branchName,
    baseBranch: p.baseBranch,
    repoId: p.repoId,
  });
}

export const scheduleSessionDeploymentTracking = internalMutation({
  args: deploymentTarget,
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session) return null;
    const next = startDeploymentPoll(session.deploymentPoll);
    await ctx.db.patch(args.sessionId, next);
    await ctx.scheduler.runAfter(
      POLL_INTERVAL_MS,
      internal.taskWorkflowActions.pollSessionDeploymentStatus,
      { ...args, generation: next.deploymentPoll.generation, attempt: 0 },
    );
    return null;
  },
});

export const postSystemAlert = internalMutation({
  args: {
    chatId: v.optional(v.id("sessionChats")),
    sessionId: v.optional(v.id("sessions")),
    content: v.string(),
    errorDetail: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    let chatId = args.chatId;
    if (chatId === undefined) {
      if (args.sessionId === undefined) {
        throw new Error("postSystemAlert needs a chatId or a sessionId");
      }
      const session = await ctx.db.get(args.sessionId);
      if (!session) return null;
      chatId = (await ensureMainChat(ctx, session))._id;
    }
    const context = await loadSessionChat(ctx.db, chatId);
    if (!context) return null;
    const alert = {
      content: args.content,
      timestamp: Date.now(),
      isSystemAlert: true,
      ...(args.errorDetail !== undefined && { errorDetail: args.errorDetail }),
    };
    if (args.chatId === undefined) {
      await ctx.db.insert("messages", { parentId: chatId, role: "assistant", ...alert });
    } else {
      await insertTurnFollowUp(ctx, { parentId: chatId, role: "assistant", ...alert });
    }
    await ctx.db.patch(chatId, { updatedAt: Date.now() });
    await ctx.db.patch(context.session._id, { updatedAt: Date.now() });
    return null;
  },
});

export const clearStuckWorkingState = internalMutation({
  args: { chatId: v.id("sessionChats") },
  returns: v.object({
    deletedPlaceholders: v.number(),
    clearedStreaming: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const messages = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("messages")
        .withIndex("by_parent_and_role", (q) =>
          q.eq("parentId", args.chatId).eq("role", "assistant"),
        )
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    let deletedPlaceholders = 0;
    for (const message of messages) {
      if (
        message.role === "assistant" &&
        message.isSystemAlert !== true &&
        message.content === "" &&
        message.finishedAt === undefined
      ) {
        await ctx.db.delete(message._id);
        deletedPlaceholders += 1;
      }
    }
    const chat = await ctx.db.get(args.chatId);
    if (chat?.syntheticTurnMessageId) {
      await finalizeOpenSyntheticTurn(
        ctx,
        args.chatId,
        chat.syntheticTurnMessageId,
      );
    }
    await clearStreamingActivity(ctx, sessionChatStreamingEntityId(args.chatId));
    await ctx.db.patch(args.chatId, {
      pendingTurn: undefined,
      syntheticTurnMessageId: undefined,
      updatedAt: Date.now(),
    });
    const turn = await findOpenTurn(ctx, args.chatId);
    if (turn) {
      await closeTurn(ctx, turn, "error", {
        error: "Turn state was cleared during recovery",
      });
    }
    return { deletedPlaceholders, clearedStreaming: true };
  },
});

export const addAssistantPlaceholder = internalMutation({
  args: {
    chatId: v.id("sessionChats"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const chat = await ctx.db.get(args.chatId);
    if (!chat) throw new Error("Chat not found");

    await insertAssistantPlaceholderIfNeeded(ctx, {
      parentId: args.chatId,
      recentLimit: 10,
      skipSystemAlerts: true,
    });
    return null;
  },
});

export const getSessionData = internalQuery({
  args: {
    chatId: v.id("sessionChats"),
    message: sessionExecuteArgs.message,
    model: aiModelValidator,
    userId: v.id("users"),
  },
  returns: v.object({
    sessionId: v.id("sessions"),
    sessionPersistenceId: sessionChatPersistenceIdValidator,
    sandboxId: v.optional(v.string()),
    status: sessionStatusValidator,
    repoOwner: v.string(),
    repoName: v.string(),
    repoId: v.id("githubRepos"),
    prompt: v.optional(v.string()),
    coordinatorContext: v.optional(coordinatorContextValidator),
    branchName: v.optional(v.string()),
    primaryPrUrl: v.optional(v.string()),
    baseBranch: v.string(),
    model: aiModelValidator,
    deploymentProjectName: v.optional(v.string()),
    attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
    linkedRepoCount: v.optional(v.number()),
    sandboxSetupPending: v.boolean(),
    ownsPullRequests: v.optional(v.boolean()),
    projectTask: v.boolean(),
    readOnlyGit: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const [{ chat, session }, user, triggeringUserMessage] = await Promise.all([
      getSessionChatOrThrow(ctx.db, args.chatId),
      args.message === undefined ? null : ctx.db.get(args.userId),
      args.message === undefined ? null : newestChatRow(ctx.db, args.chatId, { kind: "role", role: "user" }),
    ]);

    const [repo, primaryPr] = await Promise.all([
      ctx.db.get(session.repoId),
      findPrimaryPullRequest(ctx.db, {
        kind: "session",
        sessionId: session._id,
      }),
    ]);
    if (!repo) throw new Error("Repository not found");

    const prepared = args.message === undefined ? null : await buildSessionPrompt(ctx, {
      session, chat, repo, user, message: args.message, model: args.model,
    });

    return {
      sessionId: session._id,
      sessionPersistenceId: sessionChatPersistenceId(chat),
      sandboxId: session.sandboxId,
      status: session.status,
      repoOwner: repo.owner,
      repoName: repo.name,
      repoId: session.repoId,
      prompt: prepared?.prompt,
      coordinatorContext: prepared?.coordinatorContext,
      branchName: prepared?.branchName ?? (session.branchName || buildSessionBranchName(session._id)),
      primaryPrUrl: primaryPr?.prUrl,
      baseBranch: resolveSessionBaseBranch(session, repo),
      model: normalizeAIModel(args.model),
      deploymentProjectName: repo.deploymentProjectName,
      attachmentStorageIds: triggeringUserMessage?.attachmentStorageIds,
      linkedRepoCount: session.linkedRepoCount,
      sandboxSetupPending: session.sandboxSetupPending === true,
      ownsPullRequests: isStandaloneSession(session),
      projectTask: sessionOwner(session).kind === "task",
      readOnlyGit: isReadOnlySandboxOwner(sessionOwner(session)),
    };
  },
});

/** A daemon turn records this when it is claimed; a one-shot turn has no claim. */
export const recordDeliveredContext = internalMutation({
  args: {
    chatId: v.id("sessionChats"),
    turnId: v.id("turns"),
    coordinatorContext: v.optional(coordinatorContextValidator),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(
      args.chatId,
      await deliveredContext(
        ctx,
        args.coordinatorContext,
        args.coordinatorContext ? (await ctx.db.get(args.turnId))?.placeholderMessageId : undefined,
      ),
    );
    return null;
  },
});

export const updateSandboxId = internalMutation({
  args: {
    sessionId: v.id("sessions"),
    sandboxId: v.string(),
    branchName: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const updates: {
      sandboxId: string;
      branchName?: string;
      updatedAt: number;
    } = {
      sandboxId: args.sandboxId,
      updatedAt: Date.now(),
    };
    if (args.branchName) {
      updates.branchName = args.branchName;
    }
    await ctx.db.patch(args.sessionId, updates);
    return null;
  },
});

export const clearSessionClosedStatus = internalMutation({
  args: { sessionId: v.id("sessions") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.status !== "closed") return null;
    await ctx.db.patch(args.sessionId, {
      status: "active",
      sandboxError: undefined,
      updatedAt: Date.now(),
    });
    console.log(
      `[sessionWorkflow] clearSessionClosedStatus sessionId=${args.sessionId}`,
    );
    return null;
  },
});

async function notifyAnswerInThread(
  ctx: MutationCtx,
  turn: Doc<"turns">,
  success: boolean,
  context: { session: Doc<"sessions">; chat: Doc<"sessionChats"> },
): Promise<void> {
  if (!success || turn.replyTo === undefined || turn.askedBy === undefined) {
    return;
  }
  const answer =
    turn.placeholderMessageId === undefined
      ? null
      : await ctx.db.get(turn.placeholderMessageId);
  if (answer !== null && answer.replyTo !== turn.replyTo) return;
  await notifyThreadAnswer(ctx, {
    askerId: turn.askedBy,
    rootId: turn.replyTo,
    content: answer?.content ?? "",
    surface: { kind: "session", ...context },
  });
}

function silentReplyContent(
  turn: Doc<"turns"> | null,
  result: { success: boolean; result: string | null; pendingQuestion?: string },
): string | undefined {
  if (!result.success || result.pendingQuestion !== undefined) return undefined;
  if (storedPromptKind(turn) === "wake") return wakeTurnReply(result.result);
  return result.result?.trim() === SILENT_REPLY ? SILENT_REPLY : undefined;
}

export const saveResult = internalMutation({
  args: {
    stagedActivityId: v.optional(v.id("messageActivityLogs")),
    chatId: v.id("sessionChats"),
    turnId: v.id("turns"),
    success: v.boolean(),
    result: v.union(v.string(), v.null()),
    error: v.union(v.string(), v.null()),
    activityLog: v.union(v.string(), v.null()),
    model: v.optional(aiModelValidator),
    planContent: v.optional(v.string()),
    pendingQuestion: v.optional(v.string()),
    ...turnCheckpointArgs,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const [context, turn] = await Promise.all([
      loadSessionChat(ctx.db, args.chatId),
      ctx.db.get(args.turnId),
    ]);
    if (!context) return null;
    const { chat, session } = context;
    if (
      turn && !turn.open &&
      isSupersededChatResult(turn, await openTurnWorkflowId(ctx, chat._id))
    ) {
      return null;
    }

    const staged = args.stagedActivityId ? turn?.pendingActivity : undefined;
    if (args.stagedActivityId && (staged?.id !== args.stagedActivityId || turn?.entityId !== args.chatId)) {
      return null;
    }
    const designParsed = args.success ? parseDesignResult(args.result) : null;
    const extraPatch: Omit<AssistantTurnResultPatch, "content"> = {
      ...(staged ? { foldedActivity: staged } : {}),
      isSystemAlert: undefined,
      errorDetail: undefined,
      ...(designParsed
        ? {
            variations: designParsed.variations.map((variation) => ({
              label: variation.label,
              route: variation.route,
              filePath: variation.filePath,
            })),
          }
        : {}),
      ...turnCheckpointPatch(args),
    };

    const outcome = await applyChatTurnResult(ctx, {
      parentId: chat._id,
      streamingEntityId: sessionChatStreamingEntityId(chat._id),
      success: args.success,
      result: args.result,
      error: args.error,
      activityLog: args.activityLog,
      alertTitle: PUBLISH_FAILURE_ALERT_TITLE,
      pendingQuestion: args.pendingQuestion,
      model: args.model,
      content:
        designParsed !== null
          ? designParsed.summary || "Here are the design variations:"
          : silentReplyContent(turn, args),
      extraPatch,
    });
    if (staged) {
      if (outcome !== "written") await ctx.db.delete(staged.id);
      await ctx.db.patch(args.turnId, { pendingActivity: undefined });
    }
    if (outcome === "publish-failure" || outcome === "no-target") return null;
    if (turn) {
      await splitCoordinatorTurnReply(ctx, { session, chat, turn });
      if (turn.placeholderMessageId !== undefined) {
        await showLimitedAnswerInChat(ctx, turn.placeholderMessageId);
      }
    }

    const now = Date.now();
    await ctx.db.patch(chat._id, { updatedAt: now });
    const sessionPatch: {
      updatedAt: number;
      planContent?: string;
      agentBrowsingAt?: undefined;
    } = {
      updatedAt: now,
      agentBrowsingAt: undefined,
    };
    if (args.planContent && args.planContent !== session.planContent) {
      sessionPatch.planContent = args.planContent;
    }
    await ctx.db.patch(session._id, sessionPatch);
    if (turn) {
      await closeTurn(
        ctx,
        turn,
        args.success ? "done" : "error",
        args.error ? { error: args.error } : {},
      );
      await notifyAnswerInThread(ctx, turn, args.success, { session, chat });
    }
    if (args.pendingQuestion !== undefined) {
      await releaseRequestedSteers(ctx, chat._id);
    }
    await drainSessionChatQueues(ctx, session._id, chat._id);
    return null;
  },
});

/** Closes a turn whose workflow crashed, so the chat shows the error and its queue moves on. */
export const failCrashedTurn = internalMutation({
  args: {
    chatId: v.id("sessionChats"),
    turnId: v.id("turns"),
    workflowId: v.string(),
    error: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const turn = await ctx.db.get(args.turnId);
    if (turn?.open === true) {
      await ctx.runMutation(internal.sessionWorkflow.saveResult, {
        chatId: args.chatId,
        turnId: args.turnId,
        success: false,
        result: null,
        error: args.error,
        activityLog: null,
      });
    }
    const context = await loadSessionChat(ctx.db, args.chatId);
    if (context) {
      await settleSessionPrs(ctx, context.session._id, args.workflowId);
    }
    return null;
  },
});

async function claimChat(
  db: DatabaseReader,
  userId: Id<"users">,
  target: ObjectType<typeof daemonChatTargetArgs>,
) {
  const chat = target.chatId !== undefined
    ? await db.get(target.chatId)
    : target.sessionId !== undefined ? await findMainChat(db, target.sessionId) : null;
  if (chat && chat.userId !== userId && !(await hasSessionChatAccess(db, chat, userId))) {
    throw new Error("Not authorized");
  }
  return chat;
}

/** Most repos have no setup in progress. Only load the target session on a collision. */
async function setupPending(db: DatabaseReader, chat: Doc<"sessionChats">) {
  const settingUp = await db
    .query("sessions")
    .withIndex("by_repo_setup_pending", (q) =>
      q.eq("repoId", chat.repoId).eq("sandboxSetupPending", true),
    )
    .first();
  if (!settingUp) return false;
  return settingUp._id === chat.sessionId || (await db.get(chat.sessionId))?.sandboxSetupPending === true;
}

/**
 * True while `claimPendingTurn` has something to hand over. A warm daemon
 * subscribes to this, so it claims when work arrives and stays silent otherwise.
 */
export const hasPendingClaim = scopedListQuery({
  args: daemonChatTargetArgs,
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const chat = await claimChat(ctx.db, ctx.userId, args);
    if (!chat) return false;
    if (
      chat.cancelRequestedAt !== undefined ||
      chat.steerRequestedAt !== undefined ||
      chat.usageRefreshRequestedAt !== undefined ||
      (chat.pendingTaskStops ?? []).length > 0
    ) return true;
    if (!chat.pendingTurn || chat.pendingTurn.awaitingBranch) return false;
    return !(await setupPending(ctx.db, chat));
  },
});

/**
 * Daemon-pull turn claim. The warm sandbox daemon calls this when
 * `hasPendingClaim` turns true, and polls it while that signal is down; when
 * a send has staged a prompt in `chat.pendingTurn`, this atomically
 * hands it over and clears the field so the same prompt is never claimed twice
 * (which would double-execute the turn). Returns `{ prompt: null }` when nothing
 * is pending. Also doubles as the interrupt-cancel channel: `cancelRequested`
 * drains unconditionally (even mid-turn, with no pendingTurn) so a Claude
 * daemon polling during an active turn learns to abort it. Public + auth-gated
 * (via the sandbox CONVEX_TOKEN identity) to match `handleCompletion` — the
 * daemon calls it over `/api/mutation`, and internal mutations are not
 * reachable there.
 *
 * A daemon that never got the reply sends the same `claimId` again and gets
 * what that claim took, because the claim has already cleared it from the chat.
 *
 * Polls read the chat without loading the prompt or agent roster. Only a
 * successful lease or a replay of that same lease fetches the prompt.
 */
export const claimPendingTurn = authMutation({
  args: {
    ...daemonChatTargetArgs,
    model: v.optional(aiModelValidator),
    acceptTurn: v.optional(v.boolean()),
    claimId: v.optional(v.string()),
    ...steerClaimArgs,
  },
  returns: daemonClaimResultValidator,
  handler: async (ctx, args) => {
    const emptyClaim = {
      prompt: null,
      turnLifecycle: "legacy",
      attachmentUrls: [],
      stopTaskToolUseIds: [],
      cancelRequested: false,
      usageRefreshRequested: false,
    } satisfies {
      prompt: null;
      turnLifecycle: "legacy";
      attachmentUrls: string[];
      stopTaskToolUseIds: string[];
      cancelRequested: boolean;
      usageRefreshRequested: boolean;
    };
    const chat = await claimChat(ctx.db, ctx.userId, args);
    if (!chat) return emptyClaim;

    if (args.acksOnly === true) {
      await applySteerAcks(ctx, chat, args.steerAcks);
      return emptyClaim;
    }

    // Upgrade a pre-existing busy chat once, after the access check.
    if (chat.backgroundAgents && largeRoster(chat.backgroundAgents)) {
      await saveChatAgents(ctx.db, chat, chat.backgroundAgents);
    }
    const usageRefreshRequested = chat.usageRefreshRequestedAt !== undefined;

    const lostClaim =
      args.claimId !== undefined && chat.lastClaim?.claimId === args.claimId
        ? chat.lastClaim
        : undefined;
    const stopTaskToolUseIds = [
      ...new Set([
        ...(lostClaim?.stopTaskToolUseIds ?? []),
        ...(chat.pendingTaskStops ?? []),
      ]),
    ];
    const cancelRequested =
      lostClaim?.cancelRequested === true ||
      chat.cancelRequestedAt !== undefined;
    const steers = await drainSteers(ctx, chat, args);
    const drained = {
      ...emptyClaim,
      stopTaskToolUseIds,
      cancelRequested,
      usageRefreshRequested,
      steers,
    };

    // Retire the previous receipt, drain signals and transfer the pending turn
    // in one chat write. An unchanged replay needs no write at all.
    type Handoff =
      | { status: "idle" }
      | { status: "drop" }
      | { status: "replay"; turn: NonNullable<LastClaim["turn"]>; prompt: string }
      | {
          status: "leased";
          turn: NonNullable<LastClaim["turn"]>;
          prompt: string;
          context: Pick<Doc<"sessionChats">, "coordinatorContext">;
        };
    const finish = async (handoff: Handoff = { status: "idle" }) => {
      const turn = "turn" in handoff ? handoff.turn : undefined;
      const consume = handoff.status === "leased" || handoff.status === "drop";
      const signals =
        chat.pendingTaskStops !== undefined || chat.cancelRequestedAt !== undefined;
      const retire = chat.lastClaim !== undefined &&
        (!lostClaim || (lostClaim.turn !== undefined && turn === undefined));
      if (consume || signals || retire) {
        const remember = turn !== undefined || cancelRequested || stopTaskToolUseIds.length > 0;
        const lastClaim = args.claimId !== undefined && remember
          ? { claimId: args.claimId, stopTaskToolUseIds, cancelRequested, turn }
          : undefined;
        await ctx.db.patch(chat._id, {
          ...(consume ? { pendingTurn: undefined } : {}),
          ...(handoff.status === "leased" ? handoff.context : {}),
          pendingTaskStops: undefined,
          cancelRequestedAt: undefined,
          lastClaim,
        });
      }
      if (!("turn" in handoff)) return drained;
      return {
        ...drained,
        ...handoff.turn,
        prompt: handoff.prompt,
        interactionMode: "default" as const,
        turnLifecycle: "durable" as const,
      };
    };

    const lostTurn = lostClaim?.turn;
    if (lostTurn) {
      const running = await runningLeaseTurn(ctx, lostTurn);
      if (running) {
        const prompt = await readDaemonPrompt(ctx.db, running, lostTurn.prompt);
        return finish({ status: "replay", turn: lostTurn, prompt });
      }
    }

    const pending = chat.pendingTurn;
    if (
      !pending ||
      pending.awaitingBranch ||
      args.acceptTurn === false ||
      isDaemonClaimPaused({ claimPausedUntil: chat.claimPausedUntil, now: Date.now() })
    ) {
      return finish();
    }
    if (pending.model !== undefined && normalizeAIModel(pending.model) !== normalizeAIModel(args.model)) {
      console.log(
        `[sessionWorkflow] claimPendingTurn model mismatch chatId=${chat._id} pending=${pending.model} claim=${normalizeAIModel(args.model)}`,
      );
      return finish();
    }

    if (await setupPending(ctx.db, chat)) return finish();
    const claim = pending.turnId === undefined
      ? { status: "drop" as const }
      : await claimStagedTurn(ctx, pending.turnId);
    if (claim.status === "drop") return finish(claim);
    if (claim.status !== "leased") return finish();

    const [prompt, attachmentUrls, context] = await Promise.all([
      readDaemonPrompt(ctx.db, claim.turn, pending.prompt),
      resolveStorageUrls((id) => ctx.storage.getUrl(id), pending.attachmentStorageIds),
      deliveredContext(ctx, pending.coordinatorContext, claim.turn.placeholderMessageId),
    ]);
    const result = await finish({
      status: "leased",
      turn: { prompt: pending.prompt, attachmentUrls, ...claim.lease },
      prompt,
      context,
    });
    console.log(
      `[sessionWorkflow] claimPendingTurn chatId=${chat._id} claimWaitMs=${Date.now() - pending.requestedAt} attachments=${attachmentUrls.length}`,
    );
    return result;
  },
});

export const updateBackgroundAgents = authMutation({
  args: {
    ...daemonChatTargetArgs,
    agents: v.array(backgroundAgentEntryValidator),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const chatId = await resolveDaemonChatId(ctx.db, args);
    if (chatId === null) return null;
    const chat = await ctx.db.get(chatId);
    if (!chat) throw new Error("Chat not found");
    if (!(await hasSessionChatAccess(ctx.db, chat, ctx.userId)))
      throw new Error("Not authorized");
    if (args.agents.length === 0) return null;

    const backgroundAgents = mergeBackgroundAgents(
      await chatAgents(ctx.db, chat),
      args.agents,
    );
    await saveChatAgents(ctx.db, chat, backgroundAgents);
    await ctx.db.patch(chat._id, { updatedAt: Date.now() });
    await scheduleQueueDrainAfterBackgroundAgents(
      ctx,
      chat._id,
      backgroundAgents,
    );
    return null;
  },
});

export const updateGoal = authMutation({
  args: { ...daemonChatTargetArgs, goal: agentGoalArg },
  returns: v.null(),
  handler: async (ctx, args) => {
    const chatId = await resolveDaemonChatId(ctx.db, args);
    if (chatId === null) return null;
    const chat = await ctx.db.get(chatId);
    if (!chat) throw new Error("Chat not found");
    if (!(await hasSessionChatAccess(ctx.db, chat, ctx.userId)))
      throw new Error("Not authorized");
    const patch = agentGoalPatch(chat.goal, args.goal);
    if (patch) await ctx.db.patch(chat._id, patch);
    return null;
  },
});

export const requestStopBackgroundAgent = authMutation({
  args: {
    chatId: v.id("sessionChats"),
    toolUseId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const chat = await ctx.db.get(args.chatId);
    if (!chat) throw new Error("Chat not found");
    if (!(await hasSessionChatAccess(ctx.db, chat, ctx.userId)))
      throw new Error("Not authorized");

    const pending = chat.pendingTaskStops ?? [];
    if (pending.includes(args.toolUseId)) return null;

    await ctx.db.patch(chat._id, {
      pendingTaskStops: [...pending, args.toolUseId],
      updatedAt: Date.now(),
    });
    return null;
  },
});

export const ensurePendingTurn = internalMutation({
  args: {
    chatId: v.id("sessionChats"),
    prompt: v.string(),
    attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
    model: v.optional(aiModelValidator),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (args.model !== undefined && !usesChatDaemon(args.model)) return null;
    const [chat, openTurn] = await Promise.all([
      ctx.db.get(args.chatId),
      findOpenTurn(ctx, args.chatId),
    ]);
    if (!chat || !openTurn || isTurnClaimed(openTurn)) return null;
    if (
      chat.pendingTurn?.awaitingBranch === true &&
      chat.pendingTurn.turnId === openTurn._id
    ) {
      await restageDaemonPrompt(ctx, openTurn, args.prompt);
      await ctx.db.patch(args.chatId, {
        pendingTurn: {
          ...chat.pendingTurn,
          prompt: undefined,
          awaitingBranch: undefined,
        },
      });
      return null;
    }
    const last = await newestChatRow(ctx.db, args.chatId);
    if (
      !isUnclaimedOpenTurn({
        hasPendingTurn: isPendingTurnLive({
          pendingTurn: chat.pendingTurn,
          openTurnId: openTurn._id,
        }),
        lastAssistant: last,
      })
    ) {
      return null;
    }

    await restageDaemonPrompt(ctx, openTurn, args.prompt);
    const pendingTurn = {
      requestedAt: Date.now(),
      turnId: openTurn._id,
      attachmentStorageIds: args.attachmentStorageIds,
      ...(args.model !== undefined
        ? { model: normalizeAIModel(args.model) }
        : {}),
      interactionMode: "default" as const,
    };
    await ctx.db.patch(args.chatId, {
      pendingTurn,
      updatedAt: Date.now(),
    });
    console.log(
      `[sessionWorkflow] ensurePendingTurn restaged chatId=${args.chatId}`,
    );
    return null;
  },
});

export const restageOpenTurn = internalMutation({
  args: { chatId: v.id("sessionChats") },
  returns: v.union(
    v.object({ restaged: v.literal(true) }),
    v.object({ restaged: v.literal(false), reason: v.string() }),
  ),
  handler: async (ctx, args) => {
    const [context, openTurn] = await Promise.all([
      loadSessionChat(ctx.db, args.chatId),
      findOpenTurn(ctx, args.chatId),
    ]);
    if (!context) return { restaged: false as const, reason: "chat not found" };
    const { chat, session } = context;
    if (!openTurn) return { restaged: false as const, reason: "no open turn" };
    if (isTurnClaimed(openTurn)) {
      return { restaged: false as const, reason: "turn already claimed" };
    }
    const pendingTurnLive = isPendingTurnLive({
      pendingTurn: chat.pendingTurn,
      openTurnId: openTurn._id,
    });
    if (pendingTurnLive)
      return { restaged: false as const, reason: "pendingTurn already set" };

    const messages = await newestChatRows(ctx.db, args.chatId, 5);
    const lastAssistant = messages.find((m) => m.role === "assistant");
    if (
      lastAssistant === undefined ||
      !isUnclaimedOpenTurn({
        hasPendingTurn: pendingTurnLive,
        lastAssistant,
      }) ||
      lastAssistant.content !== ""
    ) {
      return {
        restaged: false as const,
        reason: "no open empty assistant placeholder",
      };
    }
    const lastUser = messages.find((m) => m.role === "user");
    if (
      !lastUser ||
      typeof lastUser.content !== "string" ||
      !lastUser.content
    ) {
      return {
        restaged: false as const,
        reason: "no user message to restage",
      };
    }

    const repo = await ctx.db.get(session.repoId);
    if (!repo) return { restaged: false as const, reason: "repo not found" };
    if (!usesChatDaemon(chat.lastModel)) {
      return {
        restaged: false as const,
        reason: "not a daemon-pull chat",
      };
    }
    const user = await ctx.db.get(session.userId);
    const { prompt, coordinatorContext } = await buildSessionPrompt(ctx, {
      session,
      chat,
      repo,
      user,
      message: lastUser.content,
      model: chat.lastModel ?? lastUser.model ?? DEFAULT_AI_MODEL,
      resendContext: true,
    });

    await restageDaemonPrompt(ctx, openTurn, prompt);
    const pendingTurn = {
      requestedAt: Date.now(),
      turnId: openTurn._id,
      attachmentStorageIds: lastUser.attachmentStorageIds,
      ...(chat.lastModel !== undefined ? { model: chat.lastModel } : {}),
      interactionMode: "default" as const,
      coordinatorContext,
    };
    await ctx.db.patch(args.chatId, {
      pendingTurn,
      updatedAt: Date.now(),
    });
    console.log(`[sessionWorkflow] restageOpenTurn chatId=${args.chatId}`);
    return { restaged: true as const };
  },
});

/**
 * Opens a turn for work the agent resumed by itself. Null while a turn the
 * person sent waits for its claim: that turn keeps its place.
 */
export const openSyntheticTurn = authMutation({
  args: {
    ...daemonChatTargetArgs,
    model: v.optional(aiModelValidator),
  },
  returns: v.union(
    v.null(),
    v.object({
      messageId: v.id("messages"),
      turnId: v.id("turns"),
      leaseGeneration: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const chatId = await resolveDaemonChatId(ctx.db, args);
    if (chatId === null) throw new Error("Chat not found");
    const { chat, session } = await getSessionChatOrThrow(ctx.db, chatId);
    if (!(await hasSessionAccess(ctx.db, session, ctx.userId)))
      throw new Error("Not authorized");
    const waiting = await findOpenTurn(ctx, chat._id);
    if (waiting !== null && !isTurnClaimed(waiting)) return null;

    const turnModel = normalizeAIModel(args.model ?? chat.lastModel);
    const continued = waiting ?? await findLatestTurn(ctx, chat._id);
    const { messageId, replyTo } = await insertTurnFollowUp(ctx, {
      parentId: chat._id,
      role: "assistant",
      content: "",
      timestamp: Date.now(),
      activityLog: "",
      isSyntheticTurn: true,
      model: turnModel,
    });
    const turnId = await openSessionChatTurn(ctx, {
      chatId: chat._id,
      sessionId: session._id,
      streamingEntityId: sessionChatStreamingEntityId(chat._id),
      placeholderMessageId: messageId,
      replyTo,
      askedBy: continued?.askedBy,
      askedInPerson: askerInPerson(continued) !== undefined,
      steeredBy: continued?.steeredBy,
      prompt: "[synthetic continuation]",
      model: turnModel,
      sandboxId: session.sandboxId,
      repoId: session.repoId,
    });
    const lease = await leaseSyntheticTurn(ctx, turnId);
    await ctx.db.patch(chat._id, {
      syntheticTurnMessageId: messageId,
      updatedAt: Date.now(),
    });
    await ctx.scheduler.runAfter(
      10 * 60 * 1000,
      internal.sessionWorkflow.handleStaleSyntheticTurn,
      { chatId: chat._id, messageId },
    );
    return { messageId, ...lease };
  },
});

export const completeSyntheticTurn = authMutation({
  args: {
    ...daemonChatTargetArgs,
    messageId: v.id("messages"),
    success: v.boolean(),
    result: v.union(v.string(), v.null()),
    error: v.union(v.string(), v.null()),
    activityLog: v.union(v.string(), v.null()),
    pendingQuestion: v.optional(v.string()),
    ...turnLeaseFenceArgs,
    ...turnCheckpointArgs,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const chatId = await resolveDaemonChatId(ctx.db, args);
    if (chatId === null) return null;
    const { chat, session } = await getSessionChatOrThrow(ctx.db, chatId);
    if (!(await hasSessionAccess(ctx.db, session, ctx.userId)))
      throw new Error("Not authorized");
    const streamingEntityId = sessionChatStreamingEntityId(chat._id);
    const turnResolution = await resolveCompletionTurn(ctx, {
      entityId: chat._id,
      turnId: args.turnId,
      leaseGeneration: args.leaseGeneration,
      placeholderMessageId: args.messageId,
    });
    if (turnResolution.status === "stale") return null;
    if (turnResolution.status === "current") {
      await advanceTurn(ctx, turnResolution.turn, "finalizing");
    }
    await clearStreamingActivity(ctx, streamingEntityId);

    const message = await ctx.db.get(args.messageId);
    if (
      !message ||
      message.parentId !== chat._id ||
      message.finishedAt !== undefined
    ) {
      await ctx.db.patch(chat._id, {
        syntheticTurnMessageId: undefined,
        updatedAt: Date.now(),
      });
      if (turnResolution.status === "current") {
        await closeTurn(ctx, turnResolution.turn, "error", {
          error: "Synthetic turn placeholder was no longer available",
        });
      }
      await drainSessionChatQueues(ctx, session._id, chat._id);
      return null;
    }

    const patch = syntheticTurnCompletionPatch(args);
    await ctx.db.patch(args.messageId, {
      ...patch,
      ...await storeActivity(ctx.db, message, patch.activityLog, patch.finishedAt),
    });

    await ctx.db.patch(chat._id, {
      syntheticTurnMessageId: undefined,
      updatedAt: Date.now(),
    });
    await ctx.db.patch(session._id, {
      updatedAt: Date.now(),
      agentBrowsingAt: undefined,
    });
    if (turnResolution.status === "current") {
      await closeTurn(
        ctx,
        turnResolution.turn,
        args.success ? "done" : "error",
        args.error ? { error: args.error } : {},
      );
    }
    await drainSessionChatQueues(ctx, session._id, chat._id);
    return null;
  },
});

export const handleStaleSyntheticTurn = internalMutation({
  args: {
    chatId: v.id("sessionChats"),
    messageId: v.id("messages"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const chat = await ctx.db.get(args.chatId);
    if (!chat || chat.syntheticTurnMessageId !== args.messageId) {
      return null;
    }

    const message = await ctx.db.get(args.messageId);
    if (!message || message.finishedAt !== undefined) {
      await ctx.db.patch(chat._id, {
        syntheticTurnMessageId: undefined,
        updatedAt: Date.now(),
      });
      return null;
    }

    const openTurn = await findOpenTurn(ctx, chat._id);
    if (openTurn && openTurn.leaseExpiresAt > Date.now()) {
      await ctx.scheduler.runAfter(
        10 * 60 * 1000,
        internal.sessionWorkflow.handleStaleSyntheticTurn,
        { chatId: chat._id, messageId: args.messageId },
      );
      return null;
    }

    const streamingEntityId = sessionChatStreamingEntityId(chat._id);
    const streaming = await readStreamingActivity(ctx, streamingEntityId);
    await finalizeCancelledAssistantMessage(ctx, message, streaming);
    if (openTurn?.placeholderMessageId === args.messageId) {
      await closeTurn(ctx, openTurn, "error", {
        error: "Synthetic turn stopped reporting activity",
      });
    }
    await clearStreamingActivity(ctx, streamingEntityId);
    await ctx.db.patch(chat._id, {
      syntheticTurnMessageId: undefined,
      updatedAt: Date.now(),
    });
    await drainSessionChatQueues(ctx, chat.sessionId, chat._id);
    return null;
  },
});

/**
 * Holds the log on the turn until saveResult atomically hands it to the reply,
 * because the workflow replays its event and save step on every later action.
 */
export async function stageCompletionActivity(
  ctx: MutationCtx,
  turn: Doc<"turns">,
  activityLog: string | null,
) {
  const stored = await storeActivity(ctx.db, {}, activityLog ?? undefined, Date.now());
  if (!stored.foldedActivity) return { activityLog };
  await ctx.db.patch(turn._id, { pendingActivity: stored.foldedActivity });
  return { activityLog: stored.activityLog ?? "[]", stagedActivityId: stored.foldedActivity.id };
}

export const handleCompletion = authMutation({
  args: {
    ...daemonChatTargetArgs,
    success: v.boolean(),
    result: v.union(v.string(), v.null()),
    error: v.union(v.string(), v.null()),
    activityLog: v.union(v.string(), v.null()),
    rawResultEvent: v.optional(v.string()),
    pendingQuestion: v.optional(v.string()),
    ...turnLeaseFenceArgs,
    ...turnCheckpointArgs,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const completionStartedAt = Date.now();
    const chatId = await resolveDaemonChatId(ctx.db, args);
    if (chatId === null) return null;
    const context = await loadSessionChat(ctx.db, chatId);
    if (!context) return null;
    const { chat, session } = context;
    const turnResolution = await resolveCompletionTurn(ctx, {
      entityId: chat._id,
      turnId: args.turnId,
      leaseGeneration: args.leaseGeneration,
    });
    if (turnResolution.status !== "current") return null;
    const { turn } = turnResolution;
    const activeWorkflowId = turn.workflowId;
    if (activeWorkflowId === undefined) return null;
    if (!(await hasSessionAccess(ctx.db, session, ctx.userId)))
      throw new Error("Not authorized");
    if (turn.pendingActivity) return null;
    await advanceTurn(ctx, turn, "finalizing");
    const activity = await stageCompletionActivity(ctx, turn, args.activityLog);

    console.log(
      `[sessionWorkflow] handleCompletion received chatId=${chat._id} success=${args.success} workflowId=${activeWorkflowId}`,
    );

    if (chat.pendingTurn !== undefined) {
      await ctx.db.patch(chat._id, { pendingTurn: undefined });
    }

    await workflow.sendEvent(ctx, {
      ...sessionCompleteEvent,
      workflowId: toWorkflowId(activeWorkflowId),
      value: {
        success: args.success,
        result: args.result,
        error: args.error,
        ...activity,
        pendingQuestion: args.pendingQuestion,
        beforeSha: args.beforeSha,
        afterSha: args.afterSha,
        beforeShas: args.beforeShas,
        afterShas: args.afterShas,
      },
    });

    await recordCompletionLog(ctx, {
      entityType: "session",
      entityId: String(chat._id),
      entityTitle: session.computerId ? "Chat on a computer" : session.title,
      repoId: session.repoId,
      rawResultEvent: args.rawResultEvent,
    });

    console.log(
      `[sessionWorkflow] handleCompletion finished in ${Date.now() - completionStartedAt}ms chatId=${chat._id}`,
    );

    return null;
  },
});
