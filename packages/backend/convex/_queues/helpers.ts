import { bumpThreadRoot } from "../_messages/replies";
import { needsFreshBranch } from "../_agentTasks/settle";
import {
  answerThreadOf,
  claimUsageLimitedComments,
  commentThreadOf,
  cutOffAnswer,
  isAutomaticContinue,
  linkCommentAnswers,
  returnAnswerToThread,
} from "../_messages/commentAnswers";
import { recordChatPoster } from "../_sessionChats/posters";
import { v } from "convex/values";
import {
  queueAutomaticContinue,
  type StickyComposerTraits,
} from "../_chat/runtimeContinue";
import { internalMutation } from "../_generated/server";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { WorkflowId } from "@convex-dev/workflow";
import { internal } from "../_generated/api";
import { isEntityDeleted } from "../numId";
import { workflow } from "../workflowManager";
import {
  DEFAULT_AI_MODEL,
  launchTraitsFromStored,
  normalizeAIModel,
  usesChatDaemon,
} from "../validators";
import type { AIProvider } from "../validators";
import { queuedMessageFields } from "../_validators/tableFields";
import { takeWaitingBriefs } from "./joinBriefs";
import { reclaimQueuedAttachments } from "./attachments";
import {
  backgroundAgentsExpireAt,
  chatAgents,
  runningBackgroundAgents,
} from "../_sessions/backgroundAgents";
import type { BackgroundAgentEntry } from "../_validators/tableFields";
import { trackSessionChatWorkflow } from "../_chat/surfaceAdapters";
import { resolveMessageCredential } from "../_userProviderAccounts/credentialSource";
import { sessionAccountHolder } from "../_projects/projectAccount";
import { resolveTurnProviderAccountId } from "../_userProviderAccounts/defaults";
import { maybeInsertModelHandoffAlert } from "../_shared/modelHandoff";
import { clearStreamingActivity } from "../streaming";
import { hasOpenChatTurn } from "../_chat/turnProjection";
import {
  activityRefForParentId,
  touchUserActivity,
} from "../_sandbox/activity";
import type { OrchestratorNotifyChild } from "../orchestratorShared";
import {
  readUsageLimitHold,
  isHeldByUsageLimit,
  type UsageLimitHold,
} from "../_queues/usageLimitReset";
import { findOpenChatQuestion } from "../pendingQuestions";
import { requestSessionSandboxStart, requestSessionSandboxStop } from "../_sessions/sandbox";
import { COMPUTER_OFFLINE_MS, isComputerOffline } from "@eva/shared/computerProtocol";
import { computerWithReport } from "../_computers/access";
import { buildSessionPrompt } from "../_sessions/sessionPrompt";
import { sessionOwner } from "../_sessions/owner";
import {
  buildDaemonPendingTurn,
  scheduleChatDaemonPrewarm,
} from "../_sessions/daemonTurn";
import {
  bindTurnWorkflow,
  closeTurn,
  askerInPerson,
  findLatestTurn,
  findOpenTurn,
  openSessionChatTurn,
  type ChatTurnEntityId,
} from "../_chat/turnStore";
import {
  listSessionChats,
  loadSessionChat,
  sessionChatStreamingEntityId,
  type SessionChatContext,
} from "../_sessionChats/helpers";
import { scanNewestChatRows } from "../_messages/taskEvents";

const BACKGROUND_AGENT_DRAIN_DELAY_MS = 15 * 1000;

type QueueSandboxState = "awake" | "asleep" | "transitioning";

function sandboxStateFromStatus(
  status: Doc<"sessions">["status"] | undefined,
): QueueSandboxState {
  if (status === "active") return "awake";
  if (status === "starting" || status === "stopping") return "transitioning";
  return "asleep";
}

type ChatQueueGuardResult<TPrepared> =
  | { ok: true; data: TPrepared }
  | { ok: false; error: string };

type ChatQueueId = Id<"sessionChats">;

type ChatQueueConfig<TId extends ChatQueueId, TEntity, TPrepared> = {
  getEntity: (ctx: MutationCtx, id: TId) => Promise<TEntity | null>;
  hasActiveWorkflow: (
    entity: TEntity,
    ctx: MutationCtx,
  ) => boolean | Promise<boolean>;
  activityParentId: (entity: TEntity, id: TId) => string;
  sandboxState: (entity: TEntity) => QueueSandboxState;
  wakeSandbox: (ctx: MutationCtx, entity: TEntity) => Promise<void>;
  restedOnAwayMachine: (ctx: MutationCtx, entity: TEntity) => Promise<boolean>;
  backgroundAgents: (entity: TEntity, ctx: MutationCtx) => Promise<BackgroundAgentEntry[] | undefined>;
  syntheticTurnMessageId: (entity: TEntity) => Id<"messages"> | undefined;
  queueHeldAt: (entity: TEntity) => number | undefined;
  streamingEntityId: (id: TId) => string;
  fallbackProvider: (entity: TEntity) => AIProvider | undefined;
  stickyTraits: (entity: TEntity) => StickyComposerTraits;
  turnAccountId: (
    ctx: MutationCtx,
    entity: TEntity,
    next: Doc<"queuedMessages">,
  ) => Promise<Id<"userProviderAccounts"> | undefined>;
  prepareGuard: (
    ctx: MutationCtx,
    entity: TEntity,
    next: Doc<"queuedMessages">,
    providerAccountId: Id<"userProviderAccounts"> | undefined,
  ) => Promise<ChatQueueGuardResult<TPrepared>>;
  insertUserMessage: (
    ctx: MutationCtx,
    id: TId,
    entity: TEntity,
    next: Doc<"queuedMessages">,
    prepared: TPrepared,
    now: number,
  ) => Promise<Id<"messages">[]>;
  startWorkflow: (
    ctx: MutationCtx,
    id: TId,
    entity: TEntity,
    next: Doc<"queuedMessages">,
    prepared: TPrepared,
    promptIds: readonly Id<"messages">[],
  ) => Promise<WorkflowId>;
  onStarted: (
    ctx: MutationCtx,
    id: TId,
    workflowId: WorkflowId,
    now: number,
  ) => Promise<void>;
  recordError: (
    ctx: MutationCtx,
    id: TId,
    content: string,
    replyTo: Id<"messages"> | undefined,
    promptIds: readonly Id<"messages">[],
  ) => Promise<void>;
  orchestratorNotifyChild: (
    ctx: MutationCtx,
    entity: TEntity,
    id: TId,
  ) => Promise<OrchestratorNotifyChild | undefined>;
  defaultStartErrorMessage: string;
};

async function isSurfaceBusy<TId extends ChatQueueId, TEntity, TPrepared>(
  ctx: MutationCtx,
  entity: TEntity,
  config: ChatQueueConfig<TId, TEntity, TPrepared>,
): Promise<boolean> {
  if (await config.hasActiveWorkflow(entity, ctx)) {
    return true;
  }
  if (
    config.sandboxState(entity) === "awake" &&
    runningBackgroundAgents(await config.backgroundAgents(entity, ctx), Date.now())
      .length > 0
  ) {
    return true;
  }
  const syntheticTurnMessageId = config.syntheticTurnMessageId(entity);
  if (syntheticTurnMessageId === undefined) {
    return false;
  }
  const syntheticTurn = await ctx.db.get(syntheticTurnMessageId);
  return syntheticTurn !== null && syntheticTurn.finishedAt === undefined;
}

async function scheduleDrainAtBackgroundAgentExpiry<
  TId extends ChatQueueId,
  TEntity,
  TPrepared,
>(
  ctx: MutationCtx,
  id: TId,
  entity: TEntity,
  config: ChatQueueConfig<TId, TEntity, TPrepared>,
): Promise<void> {
  if (await config.hasActiveWorkflow(entity, ctx)) return;
  if (config.sandboxState(entity) !== "awake") return;
  const now = Date.now();
  const expiresAt = backgroundAgentsExpireAt(
    await config.backgroundAgents(entity, ctx),
    now,
  );
  if (expiresAt === null) return;
  const queued = await ctx.db
    .query("queuedMessages")
    .withIndex("by_parent_and_order", (q) => q.eq("parentId", id))
    .order("asc")
    .first();
  if (!queued) return;
  await ctx.scheduler.runAfter(
    Math.max(0, expiresAt - now) + BACKGROUND_AGENT_DRAIN_DELAY_MS,
    internal._queues.helpers.drainQueueAfterBackgroundAgents,
    { parentId: id },
  );
}

export async function usageLimitHoldFor(
  ctx: QueryCtx,
  parentId: ChatQueueId,
  next: Doc<"queuedMessages">,
  providerAccountId: Id<"userProviderAccounts"> | undefined,
): Promise<UsageLimitHold | null> {
  const hold = await readUsageLimitHold(
    scanNewestChatRows(ctx.db, parentId, 20),
    Date.now(),
  );
  return isHeldByUsageLimit(
    hold,
    next.model ?? DEFAULT_AI_MODEL,
    providerAccountId ?? null,
  )
    ? hold
    : null;
}

/**
 * The first queued message no hold covers. A Stop holds the rows queued before
 * it, except those already shown as sent; an open question holds every row
 * queued before it was asked. The idle pause passes no `askedAt`: its alert
 * would close the question, and the next drain would wake the sandbox again.
 */
export async function nextRunnableQueuedMessage(
  ctx: QueryCtx,
  id: ChatQueueId,
  holds: { stoppedAt: number | undefined; askedAt: number | undefined },
): Promise<Doc<"queuedMessages"> | null> {
  const { stoppedAt = 0, askedAt = 0 } = holds;
  for await (const message of ctx.db
    .query("queuedMessages")
    .withIndex("by_parent_and_order", (q) => q.eq("parentId", id))
    .order("asc")) {
    if (message.createdAt <= askedAt) continue;
    if (message.createdAt > stoppedAt || message.shownAsSent === true) {
      return message;
    }
  }
  return null;
}

async function startNextQueuedChatMessage<
  TId extends ChatQueueId,
  TEntity,
  TPrepared,
>(
  ctx: MutationCtx,
  id: TId,
  config: ChatQueueConfig<TId, TEntity, TPrepared>,
  trigger: "turn-ended" | "quiet",
): Promise<boolean> {
  const entity = await config.getEntity(ctx, id);
  if (!entity) return false;
  if (trigger === "turn-ended") {
    await queueAutomaticContinue(ctx, id, config.stickyTraits(entity));
  }
  if (await isSurfaceBusy(ctx, entity, config)) {
    await scheduleDrainAtBackgroundAgentExpiry(ctx, id, entity, config);
    return false;
  }

  const watchedChild =
    trigger === "turn-ended"
      ? await config.orchestratorNotifyChild(ctx, entity, id)
      : undefined;
  async function notifyWatchingOrchestrator(status: string): Promise<void> {
    if (!watchedChild) return;
    await ctx.scheduler.runAfter(
      0,
      internal.orchestratorNotify.notifyOrchestratorOfChild,
      { child: watchedChild, status },
    );
  }

  const question = await findOpenChatQuestion(ctx.db, id);
  const queuedNext = await nextRunnableQueuedMessage(ctx, id, {
    stoppedAt: config.queueHeldAt(entity),
    askedAt: question?.finishedAt,
  });
  if (!queuedNext) {
    await notifyWatchingOrchestrator("completed");
    return false;
  }

  let providerAccountId: Id<"userProviderAccounts"> | undefined;
  try {
    providerAccountId = await config.turnAccountId(ctx, entity, queuedNext);
  } catch (error) {
    await ctx.db.delete(queuedNext._id);
    await reclaimQueuedAttachments(ctx, queuedNext);
    const reason =
      error instanceof Error ? error.message : config.defaultStartErrorMessage;
    await config.recordError(
      ctx,
      id,
      `Error: ${reason}`,
      queuedNext.replyTo,
      queuedNext.sentMessageIds ?? [],
    );
    await notifyWatchingOrchestrator("error");
    return false;
  }

  const hold = await usageLimitHoldFor(ctx, id, queuedNext, providerAccountId);
  if (hold !== null) {
    await ctx.scheduler.runAt(
      hold.resumeAt,
      internal._queues.helpers.drainQueueQuietly,
      { parentId: id },
    );
    await notifyWatchingOrchestrator("error");
    return false;
  }

  if (trigger === "quiet") {
    const sandbox = config.sandboxState(entity);
    if (sandbox === "asleep") await config.wakeSandbox(ctx, entity);
    if (sandbox !== "awake") return false;
  }
  if (await config.restedOnAwayMachine(ctx, entity)) return false;

  const joined = await takeWaitingBriefs(ctx, queuedNext);
  await ctx.db.delete(joined._id);
  const cutOff =
    joined.replyTo === undefined && isAutomaticContinue(joined.content)
      ? await cutOffAnswer(ctx, id)
      : null;
  const resumedThread = cutOff ? await answerThreadOf(ctx, id, cutOff) : undefined;
  const nextMessage = { ...joined, replyTo: joined.replyTo ?? resumedThread };

  const guard = await config.prepareGuard(
    ctx,
    entity,
    nextMessage,
    providerAccountId,
  );
  if (!guard.ok) {
    await reclaimQueuedAttachments(ctx, nextMessage);
    await config.recordError(
      ctx,
      id,
      guard.error,
      nextMessage.replyTo,
      nextMessage.sentMessageIds ?? [],
    );
    await notifyWatchingOrchestrator("error");
    return false;
  }

  await clearStreamingActivity(ctx, config.streamingEntityId(id));

  const now = Date.now();
  const promptIds = await config.insertUserMessage(
    ctx,
    id,
    entity,
    nextMessage,
    guard.data,
    now,
  );
  const replyTo = nextMessage.replyTo ?? (await commentThreadOf(ctx, promptIds));
  const activityRef = activityRefForParentId(
    ctx.db,
    config.activityParentId(entity, id),
  );
  if (activityRef) {
    await touchUserActivity(
      ctx,
      activityRef,
      { source: "chat", userId: nextMessage.userId },
      now,
    );
  }
  await maybeInsertModelHandoffAlert(
    ctx,
    id,
    nextMessage.model ?? DEFAULT_AI_MODEL,
    config.fallbackProvider(entity),
    nextMessage.replyTo,
  );

  try {
    const workflowId = await config.startWorkflow(
      ctx,
      id,
      entity,
      { ...nextMessage, replyTo },
      guard.data,
      promptIds,
    );
    if (cutOff && resumedThread) {
      await returnAnswerToThread(ctx, cutOff, resumedThread);
    }
    await config.onStarted(ctx, id, workflowId, now);
    return true;
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : config.defaultStartErrorMessage;
    await config.recordError(
      ctx,
      id,
      `Error: ${errorMessage}`,
      replyTo,
      promptIds,
    );
    await notifyWatchingOrchestrator("error");
    return false;
  }
}

export async function insertQueuedUserMessage(
  ctx: MutationCtx,
  params: {
    chatId: Id<"sessionChats">;
    session: Doc<"sessions">;
    next: Doc<"queuedMessages">;
    model: NonNullable<Doc<"queuedMessages">["model"]>;
    providerAccountId: Id<"userProviderAccounts"> | undefined;
    now: number;
  },
): Promise<Id<"messages">> {
  const { next, session, providerAccountId } = params;
  const messageId = await ctx.db.insert("messages", {
    parentId: params.chatId,
    role: "user",
    content: next.displayContent ?? next.content,
    timestamp: params.now,
    userId: next.userId,
    annotation: next.annotation,
    attachmentStorageIds: next.attachmentStorageIds,
    ...(await resolveMessageCredential(
      ctx.db,
      providerAccountId,
      await sessionAccountHolder(ctx.db, session, providerAccountId),
    )),
    model: params.model,
    reasoningLevel: next.reasoningLevel,
    runTraits: {
      thinkingEnabled: next.thinkingEnabled ?? true,
      use1mContext: next.use1mContext ?? false,
      fastMode: next.fastMode ?? false,
    },
    sentViaOrchestrator: next.sentViaOrchestrator,
    systemSender: next.systemSender,
    coordinatorLink: next.coordinatorLink,
    taskRun: next.taskRun,
  });
  const row = await ctx.db.get(messageId);
  if (row) await recordChatPoster(ctx, params.chatId, row);
  return messageId;
}

type SessionQueuePrepared = {
  repo: Doc<"githubRepos">;
  model: NonNullable<Doc<"queuedMessages">["model"]>;
  providerAccountId: Id<"userProviderAccounts"> | undefined;
};

export async function rollbackQueuedChatStart(
  ctx: MutationCtx,
  params: {
    entityId: ChatTurnEntityId;
    turnId: Id<"turns">;
    placeholderMessageId: Id<"messages">;
  },
): Promise<void> {
  const turn = await ctx.db.get(params.turnId);
  if (turn) {
    await closeTurn(ctx, turn, "error", {
      error: "Queued workflow failed to start",
    });
  }
  const placeholder = await ctx.db.get(params.placeholderMessageId);
  if (
    placeholder?.parentId === params.entityId &&
    placeholder.finishedAt === undefined
  ) {
    await ctx.db.delete(params.placeholderMessageId);
  }
}

async function bindOpenTurnWorkflow(
  ctx: MutationCtx,
  entityId: ChatTurnEntityId,
  workflowId: WorkflowId,
): Promise<void> {
  const turn = await findOpenTurn(ctx, entityId);
  if (turn) await bindTurnWorkflow(ctx, turn._id, String(workflowId));
}

const sessionChatQueueConfig: ChatQueueConfig<
  Id<"sessionChats">,
  SessionChatContext,
  SessionQueuePrepared
> = {
  getEntity: async (ctx, id) => {
    const context = await loadSessionChat(ctx.db, id);
    return context && !isEntityDeleted(context.session) ? context : null;
  },
  hasActiveWorkflow: ({ chat }, ctx) => hasOpenChatTurn(ctx.db, chat._id),
  activityParentId: ({ session }) => String(session._id),
  sandboxState: ({ session }) => sandboxStateFromStatus(session.status),
  wakeSandbox: (ctx, { session }) => requestSessionSandboxStart(ctx, session),
  restedOnAwayMachine: async (ctx, { session, chat }) => {
    const computer = session.computerId && (await computerWithReport(ctx.db, session.computerId));
    if (!computer || !isComputerOffline(computer, Date.now())) return false;
    if (await hasOpenChatTurn(ctx.db, session._id)) {
      await ctx.scheduler.runAfter(COMPUTER_OFFLINE_MS, internal._queues.helpers.drainQueueQuietly, {
        parentId: chat._id,
      });
    } else {
      await requestSessionSandboxStop(ctx, session._id);
    }
    return true;
  },
  backgroundAgents: ({ chat }, ctx) => chatAgents(ctx.db, chat),
  syntheticTurnMessageId: ({ chat }) => chat.syntheticTurnMessageId,
  queueHeldAt: ({ chat }) => chat.queueHeldAt,
  streamingEntityId: (id) => sessionChatStreamingEntityId(id),
  fallbackProvider: ({ chat }) => chat.provider,
  stickyTraits: ({ chat }) => chat,
  turnAccountId: async (ctx, { session }, next) =>
    await resolveTurnProviderAccountId(ctx.db, {
      requestedAccountId: next.providerAccountId,
      ownerUserId: await sessionAccountHolder(
        ctx.db,
        session,
        next.providerAccountId,
      ),
      model: next.model,
      changePolicy: "owner-pool",
    }),
  prepareGuard: async (ctx, { session }, next, providerAccountId) => {
    if (!next.model) {
      return { ok: false, error: "Error: Failed to start queued message." };
    }
    const repo = await ctx.db.get(session.repoId);
    if (!repo) {
      return {
        ok: false,
        error: "Error: Repository not found for queued message.",
      };
    }
    return { ok: true, data: { repo, model: next.model, providerAccountId } };
  },
  insertUserMessage: async (ctx, id, { session }, next, prepared, now) => {
    if (next.replyTo !== undefined) return [];
    if (next.shownAsSent === true) return next.sentMessageIds ?? [];
    return [
      await insertQueuedUserMessage(ctx, {
        chatId: id,
        session,
        next,
        model: prepared.model,
        providerAccountId: prepared.providerAccountId,
        now,
      }),
    ];
  },
  startWorkflow: async (ctx, id, { session, chat }, next, prepared, promptIds) => {
    const placeholderMessageId = await ctx.db.insert("messages", {
      parentId: id,
      role: "assistant",
      content: "",
      timestamp: Date.now(),
      activityLog: "",
      replyTo: next.replyTo,
    });
    if (next.replyTo !== undefined) {
      await bumpThreadRoot(ctx, next.replyTo, undefined);
    }
    await linkCommentAnswers(ctx, promptIds, placeholderMessageId);
    const isThreadReply = promptIds.length === 0 && !isAutomaticContinue(next.content);
    if (!isThreadReply) {
      await claimUsageLimitedComments(ctx, id, placeholderMessageId);
    }
    const model = normalizeAIModel(prepared.model);
    const launchTraits = launchTraitsFromStored(model, {
      reasoningLevel: next.reasoningLevel,
      thinkingEnabled: next.thinkingEnabled,
      use1mContext: next.use1mContext,
      fastMode: next.fastMode,
    });
    const daemon = usesChatDaemon(model);
    const [awaitingBranch, credentialOwnerUserId, user] = await Promise.all([
      daemon && needsFreshBranch(ctx.db, session),
      sessionAccountHolder(ctx.db, session, prepared.providerAccountId),
      daemon ? ctx.db.get(next.userId) : null,
    ]);
    const daemonLaunch = {
      userId: next.userId,
      ...launchTraits,
      providerAccountId: prepared.providerAccountId,
      credentialOwnerUserId,
    };
    const preparedPrompt = daemon
      ? await buildSessionPrompt(ctx, {
          session,
          chat,
          repo: prepared.repo,
          user,
          message: next.content,
          model,
        })
      : undefined;
    const turnId = await openSessionChatTurn(ctx, {
      chatId: id,
      sessionId: session._id,
      streamingEntityId: sessionChatStreamingEntityId(id),
      placeholderMessageId,
      prompt: next.content,
      daemonPrompt: awaitingBranch ? undefined : preparedPrompt?.prompt,
      attachmentStorageIds: next.attachmentStorageIds,
      model: prepared.model,
      sandboxId: session.sandboxId,
      repoId: session.repoId,
      replyTo: next.replyTo,
      askedBy: next.userId,
      askedInPerson: next.fromPerson ?? askerInPerson(await findLatestTurn(ctx, id)) === next.userId,
      taskRun: next.taskRun,
    });
    if (preparedPrompt) {
      await ctx.db.patch(id, {
        pendingTurn: buildDaemonPendingTurn({
          daemonLaunch,
          turnId,
          attachmentStorageIds: next.attachmentStorageIds,
          model,
          coordinatorContext: preparedPrompt.coordinatorContext,
          awaitingBranch,
        }),
      });
      await scheduleChatDaemonPrewarm(ctx, {
        session,
        chat,
        model,
        daemonLaunch,
      });
    }
    try {
      return await workflow.start(
        ctx,
        internal.sessionWorkflow.sessionExecuteWorkflow,
        {
          chatId: id,
          message: daemon && !awaitingBranch ? undefined : next.content,
          model: prepared.model,
          ...launchTraits,
          providerAccountId: prepared.providerAccountId,
          credentialOwnerUserId,
          userId: next.userId,
          installationId: prepared.repo.installationId,
          turnId,
        },
      );
    } catch (error) {
      await rollbackQueuedChatStart(ctx, {
        entityId: id,
        turnId,
        placeholderMessageId,
      });
      throw error;
    }
  },
  onStarted: async (ctx, id, workflowId, now) => {
    await bindOpenTurnWorkflow(ctx, id, workflowId);
    await ctx.db.patch(id, { updatedAt: now });
    await trackSessionChatWorkflow(ctx, id, workflowId);
  },
  recordError: async (ctx, id, content, replyTo, promptIds) => {
    const errorId = await ctx.db.insert("messages", {
      parentId: id,
      role: "assistant",
      content,
      timestamp: Date.now(),
      replyTo,
    });
    if (replyTo !== undefined) await bumpThreadRoot(ctx, replyTo, undefined);
    await linkCommentAnswers(ctx, promptIds, errorId);
    await ctx.db.patch(id, { updatedAt: Date.now() });
  },
  orchestratorNotifyChild: async (ctx, { session }, id) => {
    const owner = sessionOwner(session);
    if (owner.kind === "project") {
      const project = await ctx.db.get(owner.projectId);
      return project?.watchedByAve === undefined
        ? undefined
        : { kind: "project", projectId: owner.projectId };
    }
    return session.watchedByAve === undefined
      ? undefined
      : { kind: "session", sessionId: session._id, chatId: id };
  },
  defaultStartErrorMessage: "Failed to start queued message.",
};

export async function drainSessionChatQueues(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  finishedChatId?: Id<"sessionChats">,
  trigger: "turn-ended" | "quiet" = "turn-ended",
): Promise<boolean> {
  if (finishedChatId !== undefined) {
    return await startNextQueuedChatMessage(
      ctx,
      finishedChatId,
      sessionChatQueueConfig,
      trigger,
    );
  }
  let started = false;
  for (const chat of await listSessionChats(ctx.db, sessionId)) {
    if (await startNextQueuedChatMessage(ctx, chat._id, sessionChatQueueConfig, "quiet")) started = true;
  }
  return started;
}

export async function drainChatQueueQuietly(
  ctx: MutationCtx,
  parentId: string,
): Promise<boolean> {
  const sessionId = ctx.db.normalizeId("sessions", parentId);
  if (sessionId) {
    await drainSessionChatQueues(ctx, sessionId, undefined, "quiet");
    return false;
  }
  const chatId = ctx.db.normalizeId("sessionChats", parentId);
  if (chatId) {
    return startNextQueuedChatMessage(
      ctx,
      chatId,
      sessionChatQueueConfig,
      "quiet",
    );
  }
  return false;
}

export const drainQueueQuietly = internalMutation({
  args: { parentId: queuedMessageFields.parentId },
  returns: v.null(),
  handler: async (ctx, args) => {
    await drainChatQueueQuietly(ctx, args.parentId);
    return null;
  },
});

export const drainQueueAfterBackgroundAgents = internalMutation({
  args: { parentId: queuedMessageFields.parentId },
  returns: v.null(),
  handler: async (ctx, args) => {
    const chatId = ctx.db.normalizeId("sessionChats", args.parentId);
    if (chatId) {
      const chat = await ctx.db.get(chatId);
      if (chat) await drainSessionChatQueues(ctx, chat.sessionId, chatId);
    }
    return null;
  },
});

export async function scheduleQueueDrainAfterBackgroundAgents(
  ctx: MutationCtx,
  parentId: ChatQueueId,
  mergedAgents: BackgroundAgentEntry[],
): Promise<void> {
  if (runningBackgroundAgents(mergedAgents, Date.now()).length > 0) {
    return;
  }
  await ctx.scheduler.runAfter(
    BACKGROUND_AGENT_DRAIN_DELAY_MS,
    internal._queues.helpers.drainQueueAfterBackgroundAgents,
    { parentId },
  );
}
