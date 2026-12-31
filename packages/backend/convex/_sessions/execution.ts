import { canUseSessionSandbox } from "./owner";
import { needsFreshBranch } from "../_agentTasks/settle";
import { v, type Infer } from "convex/values";
import { MAX_CHAT_ATTACHMENTS, mentionsEva } from "@eva/shared";
import { internal } from "../_generated/api";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "../_generated/server";
import { workflow } from "../workflowManager";
import { assertTaskNotArchived, authAction, authMutation, hasSessionAccess } from "../functions";
import { assertMayInstruct, refuseControlChat } from "../_auth/computerControl";
import { isPersonCalling } from "../_auth/sandboxIdentity";
import { isFromPerson } from "../_messages/chatPost";
import {
  aiModelValidator,
  coordinatorTaskArgValidator,
  launchTraitsFromStored,
  normalizeAIModel,
  type previewAnnotationValidator,
  reasoningLevelValidator,
  systemSenderValidator,
  type SystemSender,
  usesChatDaemon,
} from "../validators";
import { trackSessionChatWorkflow } from "../workflowWatchdog";
import { clearStreamingActivity } from "../streaming";
import {
  drainChatQueueQuietly,
  drainSessionChatQueues,
} from "../_queues/helpers";
import { buildSessionPrompt, SESSION_TOOLS } from "./sessionPrompt";
import {
  buildDaemonPendingTurn,
  scheduleChatDaemonPrewarm,
  scheduleChatRunnerKill,
} from "./daemonTurn";
import { resolveTurnProviderAccountId } from "../_userProviderAccounts/defaults";
import { resolveMessageCredential } from "../_userProviderAccounts/credentialSource";
import {
  resultTargetMessage,
  selectUsageLimitRetryUserMessage,
} from "./resultTarget";
import { routePersonChatMessage } from "../_projects/reports";
import {
  coordinatorLinkToTask,
  type CoordinatorLink,
} from "../_projects/exchange";
import { recordPersonChatPost } from "../chatReads";
import {
  ensureOwnerChat,
  reviveCoordinatorSession,
  type OwnerEntity,
} from "./ownedSession";
import { sessionAccountHolder } from "../_projects/projectAccount";
import { reopenDoneSession } from "./archive";
import { startPendingSession } from "../_agentTasks/pendingSession";
import { postQuietPersonMessage } from "./quietMessages";
import type { Doc, Id } from "../_generated/dataModel";
import {
  notifyChatMentions,
  notifyThreadReply,
} from "../_mentions/notifyChatMentions";
import {
  bumpThreadRoot,
  buildThreadPrompt,
} from "../_messages/replies";
import { joinThreadOnReply } from "../_messages/threadParticipants";
import { composerTraitFields } from "../_shared/composerTraits";
import { cancelChatTurn } from "../_chat/cancelRace";
import { isSandboxClosingStatus } from "../_sandbox/closingStatus";
import { touchUserActivity } from "../_sandbox/activity";
import { askerInPerson, bindTurnWorkflow, findOpenTurn, openSessionChatTurn } from "../_chat/turnStore";
import { steerQueuedMessage } from "../_chat/steer";
import { dropUsageLimitResume } from "../_chat/runtimeContinue";
import { releaseRequestedSteers } from "../_chat/steerClaim";
import {
  hasOpenChatTurn,
  openTurnWorkflowId,
} from "../_chat/turnProjection";
import { loadStallRetryPrompt } from "../_chat/stallRetry";
import { sendInstantly, takesInstantSend } from "../_chat/instantSend";
import {
  getSessionChatOrThrow,
  getSessionChatWithAccess,
  findMainChat,
  loadSessionChat,
  sessionChatPersistenceId,
  sessionChatPersistenceIdValidator,
  sessionChatStreamingEntityId,
  type SessionChatContext,
} from "../_sessionChats/helpers";
import { userAuth } from "../_auth/currentUser";
import { isTaskEvent, newestChatRows } from "../_messages/taskEvents";
import {
  answerThreadOf,
  claimUsageLimitedComments,
  moveCommentAnswers,
  returnAnswerToThread,
} from "../_messages/commentAnswers";

export type TurnSettings = {
  model: Doc<"turns">["model"];
  reasoningLevel?: Doc<"sessionChats">["lastReasoningLevel"];
  thinkingEnabled?: boolean;
  use1mContext?: boolean;
  fastMode?: boolean;
  providerAccountId?: Id<"userProviderAccounts">;
  attachmentStorageIds?: Id<"_storage">[];
};

const sendOutcomeValidator = v.union(
  v.literal("started"),
  v.literal("queued"),
  v.literal("posted"),
);

function sessionActivityRef(session: Doc<"sessions">) {
  return { kind: "session" as const, entityId: String(session._id) };
}

async function stageAndStartChatTurn(
  ctx: MutationCtx,
  params: {
    context: SessionChatContext;
    repo: Doc<"githubRepos">;
    actingUserId: Id<"users">;
    askedBy?: Id<"users">;
    askedInPerson?: boolean;
    steeredBy?: Id<"users">[];
    message: string;
    settings: TurnSettings;
    replyTo?: Id<"messages">;
    taskRun?: Doc<"turns">["taskRun"];
  },
): Promise<Id<"messages">> {
  const { chat, session } = params.context;
  const { settings } = params;
  const [stickyProviderAccountId, user] = await Promise.all([
    sessionAccountHolder(ctx.db, session, settings.providerAccountId).then(
      (ownerUserId) =>
        resolveTurnProviderAccountId(ctx.db, {
          requestedAccountId: settings.providerAccountId,
          ownerUserId,
          model: settings.model,
          changePolicy: "owner-pool",
        }),
    ),
    ctx.db.get(params.actingUserId),
  ]);
  const credentialOwnerUserId = await sessionAccountHolder(
    ctx.db,
    session,
    stickyProviderAccountId,
  );
  const streamingEntityId = sessionChatStreamingEntityId(chat._id);

  await clearStreamingActivity(ctx, streamingEntityId);

  const placeholderMessageId = await ctx.db.insert("messages", {
    parentId: chat._id,
    role: "assistant",
    content: "",
    timestamp: Date.now(),
    activityLog: "",
    replyTo: params.replyTo,
  });
  if (params.replyTo !== undefined) {
    await bumpThreadRoot(ctx, params.replyTo, undefined);
  }

  const normalizedModel = normalizeAIModel(settings.model);
  const usesDaemonPull = usesChatDaemon(normalizedModel);
  const [{ prompt, coordinatorContext }, awaitingBranch] = await Promise.all([
    buildSessionPrompt(ctx, {
      session,
      chat,
      repo: params.repo,
      user,
      message: params.message,
      model: settings.model,
    }),
    usesDaemonPull && needsFreshBranch(ctx.db, session),
  ]);

  const launchTraits = launchTraitsFromStored(normalizedModel, {
    reasoningLevel: settings.reasoningLevel,
    thinkingEnabled: settings.thinkingEnabled,
    use1mContext: settings.use1mContext,
    fastMode: settings.fastMode,
  });
  const daemonLaunch = {
    userId: params.actingUserId,
    ...launchTraits,
    providerAccountId: stickyProviderAccountId,
    credentialOwnerUserId,
  };
  const turnId = await openSessionChatTurn(ctx, {
    chatId: chat._id,
    sessionId: session._id,
    streamingEntityId,
    placeholderMessageId,
    replyTo: params.replyTo,
    askedBy: params.askedBy ?? params.actingUserId,
    askedInPerson: params.askedInPerson,
    steeredBy: params.steeredBy,
    prompt,
    daemonPrompt: usesDaemonPull && !awaitingBranch ? prompt : undefined,
    attachmentStorageIds: settings.attachmentStorageIds,
    model: normalizedModel,
    sandboxId: session.sandboxId,
    repoId: session.repoId,
    taskRun: params.taskRun,
  });
  const pendingTurn = usesDaemonPull
    ? buildDaemonPendingTurn({
        daemonLaunch,
        turnId,
        attachmentStorageIds: settings.attachmentStorageIds,
        model: normalizedModel,
        coordinatorContext,
        awaitingBranch,
      })
    : undefined;
  const now = Date.now();
  await ctx.db.patch(chat._id, {
    pendingTurn,
    providerAccountId: stickyProviderAccountId,
    lastModel: normalizedModel,
    ...composerTraitFields(settings),
    updatedAt: now,
  });
  await ctx.db.patch(session._id, { updatedAt: now });

  if (usesDaemonPull) {
    await scheduleChatDaemonPrewarm(ctx, {
      session,
      chat,
      model: normalizedModel,
      daemonLaunch,
    });
  }

  const workflowId = await workflow.start(
    ctx,
    internal.sessionWorkflow.sessionExecuteWorkflow,
    {
      chatId: chat._id,
      message: pendingTurn && !pendingTurn.awaitingBranch ? undefined : params.message,
      model: settings.model,
      ...launchTraits,
      providerAccountId: stickyProviderAccountId,
      credentialOwnerUserId,
      userId: params.actingUserId,
      installationId: params.repo.installationId,
      turnId,
    },
  );

  await bindTurnWorkflow(ctx, turnId, String(workflowId));
  await trackSessionChatWorkflow(ctx, chat._id, workflowId);
  return placeholderMessageId;
}

async function threadTurnMessage(
  ctx: MutationCtx,
  session: Doc<"sessions">,
  replyTo: Id<"messages"> | undefined,
  content: string,
): Promise<{ message: string; replyTo?: Id<"messages"> }> {
  const root = replyTo === undefined ? null : await ctx.db.get(replyTo);
  if (!root) return { message: content };
  if (root.content === content) return { message: content, replyTo: root._id };
  return {
    message: await buildThreadPrompt(ctx.db, { root, ask: content, session }),
    replyTo: root._id,
  };
}

/**
 * The person a turn runs as. On a computer it is always the owner: a turn that
 * a teammate caused must not put the teammate's access on the owner's machine.
 */
export function turnUserId(
  session: Pick<Doc<"sessions">, "computerId" | "userId">,
  userId: Id<"users">,
): Id<"users"> {
  return session.computerId ? session.userId : userId;
}

async function enqueueChatMessage(
  ctx: MutationCtx,
  params: {
    context: SessionChatContext;
    userId: Id<"users">;
    content: string;
    displayContent?: string;
    annotation?: Infer<typeof previewAnnotationValidator>;
    settings: TurnSettings;
    sentViaOrchestrator?: boolean;
    systemSender?: SystemSender;
    coordinatorLink?: CoordinatorLink;
    replyTo?: Id<"messages">;
    taskRun?: Doc<"queuedMessages">["taskRun"];
  },
): Promise<Id<"queuedMessages">> {
  const { chat, session } = params.context;
  await assertMayInstruct(ctx, session);
  const { settings } = params;
  const providerAccountId = await resolveTurnProviderAccountId(ctx.db, {
    requestedAccountId: settings.providerAccountId,
    ownerUserId: await sessionAccountHolder(
      ctx.db,
      session,
      settings.providerAccountId,
    ),
    model: settings.model,
    changePolicy: "owner-pool",
  });
  const now = Date.now();
  const queuedId = await ctx.db.insert("queuedMessages", {
    parentId: chat._id,
    taskSessionId: params.taskRun ? session._id : undefined,
    content: params.content,
    displayContent: params.displayContent,
    annotation: params.annotation,
    createdAt: now,
    order: now,
    userId: turnUserId(session, params.userId),
    model: settings.model,
    reasoningLevel: settings.reasoningLevel,
    thinkingEnabled: settings.thinkingEnabled,
    use1mContext: settings.use1mContext,
    fastMode: settings.fastMode,
    providerAccountId,
    attachmentStorageIds: settings.attachmentStorageIds,
    sentViaOrchestrator: params.sentViaOrchestrator,
    fromPerson: await isPersonCalling(ctx),
    systemSender: params.systemSender,
    coordinatorLink: params.coordinatorLink,
    replyTo: params.replyTo,
    taskRun: params.taskRun,
  });
  await ctx.db.patch(chat._id, {
    lastModel: settings.model,
    providerAccountId,
    ...composerTraitFields(settings),
    updatedAt: now,
  });
  await ctx.db.patch(session._id, { updatedAt: now });
  return queuedId;
}

/**
 * Retries a stalled turn once so its work is not lost: an empty stall
 * replays the user's prompt, a stall after some output resumes the same
 * conversation with a short continue prompt. No new user bubble: the
 * original message stays and a new placeholder opens below the stall alert.
 * A task run resumes as a task run. One shot: a second stall of the same
 * prompt stays failed.
 */
export const retryStalledSessionTurn = internalMutation({
  args: {
    chatId: v.id("sessionChats"),
    turnId: v.id("turns"),
    sandboxStopped: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const [context, turn] = await Promise.all([
      loadSessionChat(ctx.db, args.chatId),
      ctx.db.get(args.turnId),
    ]);
    if (!context || !turn) return null;
    const { chat, session } = context;

    const retry = await loadStallRetryPrompt(ctx.db, {
      parentId: chat._id,
      sandboxStopped: args.sandboxStopped,
      hasActiveWorkflow: await hasOpenChatTurn(ctx.db, chat._id),
    });
    if (retry === null) return null;

    const repo = await ctx.db.get(session.repoId);
    if (!repo) return null;

    const actingUserId = session.createdBy ?? session.userId;
    const answerId = await stageAndStartChatTurn(ctx, {
      context,
      repo,
      actingUserId,
      askedBy: turn.askedBy,
      askedInPerson: askerInPerson(turn) !== undefined,
      steeredBy: turn.steeredBy,
      taskRun: turn.taskRun,
      ...(retry.resumes
        ? { message: retry.prompt, replyTo: turn.replyTo }
        : await threadTurnMessage(ctx, session, turn.replyTo, retry.prompt)),
      settings: {
        model: turn.model,
        reasoningLevel: chat.lastReasoningLevel,
        thinkingEnabled: chat.lastThinkingEnabled,
        use1mContext: chat.lastUse1mContext,
        fastMode: chat.lastFastMode,
        providerAccountId: chat.providerAccountId,
        attachmentStorageIds: turn.attachmentStorageIds,
      },
    });
    if (turn.placeholderMessageId !== undefined) {
      await moveCommentAnswers(ctx, turn.placeholderMessageId, answerId);
    }
    console.log(
      `[sessions] retryStalledSessionTurn chatId=${args.chatId} turnId=${args.turnId} resumes=${retry.resumes}`,
    );
    return null;
  },
});

export const retryLastTurnWithAccount = authMutation({
  args: {
    chatId: v.id("sessionChats"),
    providerAccountId: v.union(v.id("userProviderAccounts"), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const context = await getSessionChatWithAccess(
      ctx.db,
      args.chatId,
      ctx.userId,
    );
    const { chat, session } = context;
    if (
      (await hasOpenChatTurn(ctx.db, chat._id)) ||
      chat.pendingTurn !== undefined
    ) {
      throw new Error("A turn is already running");
    }
    const [recent, repo] = await Promise.all([
      newestChatRows(ctx.db, chat._id, 20),
      ctx.db.get(session.repoId),
    ]);
    const userMessage = selectUsageLimitRetryUserMessage(recent);
    const failed = resultTargetMessage(recent);
    if (!repo) throw new Error("Repository not found");

    const providerAccountId = args.providerAccountId ?? undefined;
    const ownerUserId = await sessionAccountHolder(
      ctx.db,
      session,
      providerAccountId,
    );
    await ctx.db.patch(userMessage._id, {
      ...(await resolveMessageCredential(
        ctx.db,
        providerAccountId,
        ownerUserId,
      )),
    });

    const thread = failed && (await answerThreadOf(ctx, chat._id, failed));
    await dropUsageLimitResume(ctx, chat._id);
    const answerId = await stageAndStartChatTurn(ctx, {
      context,
      repo,
      actingUserId: ctx.userId,
      askedInPerson: userMessage.userId === ctx.userId && isFromPerson(userMessage),
      taskRun: userMessage.taskRun,
      ...(await threadTurnMessage(
        ctx,
        session,
        thread,
        userMessage.content,
      )),
      settings: {
        model: userMessage.model ?? normalizeAIModel(chat.lastModel),
        reasoningLevel: userMessage.reasoningLevel ?? chat.lastReasoningLevel,
        thinkingEnabled: chat.lastThinkingEnabled,
        use1mContext: chat.lastUse1mContext,
        fastMode: chat.lastFastMode,
        providerAccountId,
        attachmentStorageIds: userMessage.attachmentStorageIds,
      },
    });
    if (failed?.replyTo === undefined) {
      await claimUsageLimitedComments(ctx, chat._id, answerId);
      if (failed && thread) await returnAnswerToThread(ctx, failed, thread);
    } else {
      await moveCommentAnswers(ctx, failed._id, answerId);
    }
    console.log(
      `[sessions] retryLastTurnWithAccount chatId=${args.chatId} providerAccountId=${String(args.providerAccountId)}`,
    );
    return null;
  },
});

/**
 * Fired when a session's chat opens: boot its daemon ahead of the user's first
 * message so that message is warm instead of paying a ~20s cold respawn.
 * No-op unless the session already has a sandbox and uses a daemon provider.
 * Best-effort and cheap to call repeatedly (the action skips if already warm).
 */
export const prewarmDaemon = authMutation({
  args: { chatId: v.id("sessionChats") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const context = await loadSessionChat(ctx.db, args.chatId);
    if (!context) return null;
    const { chat, session } = context;
    const sandboxId = session.sandboxId;
    if (!sandboxId) return null;
    if (isSandboxClosingStatus(session.status)) return null;
    if (!(await hasSessionAccess(ctx.db, session, ctx.userId)))
      throw new Error("Not authorized");
    const credentialOwnerUserId = await sessionAccountHolder(
      ctx.db,
      session,
      chat.providerAccountId,
    );
    const normalizedModel = normalizeAIModel(chat.lastModel);
    await ctx.scheduler.runAfter(0, internal.sandbox.prewarmSessionDaemon, {
      sandboxId,
      chatId: chat._id,
      repoId: session.repoId,
      userId: session.userId,
      model: normalizedModel,
      ...launchTraitsFromStored(normalizedModel, {
        reasoningLevel: chat.lastReasoningLevel,
        thinkingEnabled: chat.lastThinkingEnabled,
        use1mContext: chat.lastUse1mContext,
        fastMode: chat.lastFastMode,
      }),
      allowedTools: SESSION_TOOLS,
      providerAccountId: chat.providerAccountId,
      credentialOwnerUserId,
      sessionPersistenceId: sessionChatPersistenceId(chat),
    });
    return null;
  },
});

export const prewarmDaemonNow = authAction({
  args: { chatId: v.id("sessionChats") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const data = await ctx.runQuery(
      internal.sessionWorkflow.getDaemonPrewarmData,
      { chatId: args.chatId, userId: ctx.userId },
    );
    if (!data) return null;
    await ctx.runAction(internal.sandbox.prewarmSessionDaemon, {
      sandboxId: data.sandboxId,
      chatId: args.chatId,
      repoId: data.repoId,
      userId: data.ownerUserId,
      model: data.model,
      reasoningLevel: data.reasoningLevel,
      thinkingEnabled: data.thinkingEnabled,
      use1mContext: data.use1mContext,
      fastMode: data.fastMode,
      allowedTools: SESSION_TOOLS,
      providerAccountId: data.providerAccountId,
      credentialOwnerUserId: data.credentialOwnerUserId,
      sessionPersistenceId: data.sessionPersistenceId,
    });
    return null;
  },
});

export const getDaemonPrewarmData = internalQuery({
  args: {
    chatId: v.id("sessionChats"),
    userId: v.id("users"),
  },
  returns: v.union(
    v.null(),
    v.object({
      sandboxId: v.string(),
      repoId: v.id("githubRepos"),
      ownerUserId: v.id("users"),
      credentialOwnerUserId: v.id("users"),
      model: aiModelValidator,
      reasoningLevel: v.optional(reasoningLevelValidator),
      thinkingEnabled: v.optional(v.boolean()),
      use1mContext: v.optional(v.boolean()),
      fastMode: v.optional(v.boolean()),
      providerAccountId: v.optional(v.id("userProviderAccounts")),
      sessionPersistenceId: sessionChatPersistenceIdValidator,
    }),
  ),
  handler: async (ctx, args) => {
    const { chat, session } = await getSessionChatOrThrow(ctx.db, args.chatId);
    if (
      !(await canUseSessionSandbox(session, args.userId, () =>
        hasSessionAccess(ctx.db, session, args.userId),
      ))
    ) {
      throw new Error("Not authorized");
    }
    if (!session.sandboxId || isSandboxClosingStatus(session.status)) {
      return null;
    }
    const normalizedModel = normalizeAIModel(chat.lastModel);
    return {
      sandboxId: session.sandboxId,
      repoId: session.repoId,
      ownerUserId: session.userId,
      credentialOwnerUserId: await sessionAccountHolder(
        ctx.db,
        session,
        chat.providerAccountId,
      ),
      model: normalizedModel,
      ...launchTraitsFromStored(normalizedModel, {
        reasoningLevel: chat.lastReasoningLevel,
        thinkingEnabled: chat.lastThinkingEnabled,
        use1mContext: chat.lastUse1mContext,
        fastMode: chat.lastFastMode,
      }),
      providerAccountId: chat.providerAccountId,
      sessionPersistenceId: sessionChatPersistenceId(chat),
    };
  },
});

export const sendFromMcp = internalMutation({
  args: {
    clerkUserId: v.string(),
    chatId: v.string(),
    message: v.string(),
    model: aiModelValidator,
    providerAccountId: v.optional(v.id("userProviderAccounts")),
    sentViaOrchestrator: v.boolean(),
    systemSender: v.optional(systemSenderValidator),
    coordinatorTask: v.optional(coordinatorTaskArgValidator),
    attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
  },
  returns: sendOutcomeValidator,
  handler: async (ctx, args) => {
    const content = args.message.trim();
    if (!content) throw new Error("The message is empty");
    const user = await userAuth.getUserByClerkId(ctx, args.clerkUserId);
    if (!user) throw new Error("User not found");
    const chatId = ctx.db.normalizeId("sessionChats", args.chatId);
    if (!chatId) throw new Error("Chat not found");
    const context = await getSessionChatWithAccess(ctx.db, chatId, user._id);
    refuseControlChat(context.session);
    const coordinatorLink = args.coordinatorTask
      ? await coordinatorLinkToTask(ctx.db, args.coordinatorTask)
      : undefined;
    return await sendSessionChatMessage(ctx, {
      context,
      userId: user._id,
      content,
      settings: {
        model: args.model,
        providerAccountId: args.providerAccountId,
        attachmentStorageIds: args.attachmentStorageIds,
      },
      personTyped: false,
      sentViaOrchestrator: args.sentViaOrchestrator,
      systemSender: args.systemSender,
      coordinatorLink,
    });
  },
});

async function isTurnAnswering(ctx: MutationCtx, root: Doc<"messages">): Promise<boolean> {
  const chatId = ctx.db.normalizeId("sessionChats", root.parentId);
  const turn = chatId ? await findOpenTurn(ctx, chatId) : null;
  if (!turn) return false;
  return (
    turn.replyTo === root._id ||
    (root.answerId !== undefined && turn.placeholderMessageId === root.answerId)
  );
}

export async function addThreadReply(
  ctx: MutationCtx,
  params: {
    userId: Id<"users">;
    rootId: string;
    content: string;
    settings: TurnSettings;
    inChat?: Id<"sessionChats">;
    steer?: boolean;
  },
): Promise<Id<"messages">> {
  const content = params.content.trim();
  const attachmentStorageIds = params.settings.attachmentStorageIds ?? [];
  if (!content && attachmentStorageIds.length === 0) {
    throw new Error("A reply needs text or a file");
  }
  if (attachmentStorageIds.length > MAX_CHAT_ATTACHMENTS) {
    throw new Error(`A reply can have up to ${MAX_CHAT_ATTACHMENTS} files`);
  }
  const targetId = ctx.db.normalizeId("messages", params.rootId);
  const target = targetId ? await ctx.db.get(targetId) : null;
  if (!target) throw new Error("This message cannot take replies yet");
  const root =
    target.replyTo === undefined ? target : await ctx.db.get(target.replyTo);
  if (!root) throw new Error("Message not found");
  if (isTaskEvent(root)) throw new Error("A task change cannot take replies");
  const chatId = ctx.db.normalizeId("sessionChats", root.parentId);
  if (!chatId) throw new Error("Replies work in session chats only");
  if (params.inChat !== undefined && params.inChat !== chatId) {
    throw new Error("Message not found");
  }
  const context = await getSessionChatWithAccess(ctx.db, chatId, params.userId);
  const { chat, session } = context;
  await assertTaskNotArchived(ctx.db, session);

  const replyId = await ctx.db.insert("messages", {
    parentId: root.parentId,
    role: "user",
    content,
    timestamp: Date.now(),
    userId: params.userId,
    replyTo: root._id,
    ...(attachmentStorageIds.length > 0 ? { attachmentStorageIds } : {}),
  });
  await bumpThreadRoot(ctx, root._id, params.userId);
  await touchUserActivity(ctx, sessionActivityRef(session), {
    source: "chat",
    userId: params.userId,
  });

  const surface = { kind: "session" as const, session, chat };
  const mentionedIds = await notifyChatMentions(ctx, {
    content,
    authorUserId: params.userId,
    surface,
    threadRoot: root,
  });
  const reply = await ctx.db.get(replyId);
  if (!reply) throw new Error("Reply not stored");
  await joinThreadOnReply(ctx, {
    root,
    reply,
    replierId: params.userId,
    mentionedIds,
    repoId: session.repoId,
  });
  await notifyThreadReply(ctx, {
    content,
    authorUserId: params.userId,
    rootId: root._id,
    mentionedIds,
    surface,
  });

  if (mentionsEva(content)) {
    const queuedId = await enqueueChatMessage(ctx, {
      context,
      userId: params.userId,
      content: await buildThreadPrompt(ctx.db, { root, ask: content, session }),
      displayContent: content,
      settings: params.settings,
      replyTo: root._id,
    });
    const queued =
      params.steer === true && (await isTurnAnswering(ctx, root))
        ? await ctx.db.get(queuedId)
        : null;
    if (queued) await steerQueuedMessage(ctx, queued);
    else await drainChatQueueQuietly(ctx, chat._id);
  }
  return replyId;
}

/**
 * Queues a user message on a session chat and sends it at once when the chat
 * is idle. The caller checks repo access. Shared by `chats.send` (both apps)
 * and MCP's `sendFromMcp`. Returns whether the message started a turn,
 * queued, or was stored as a quiet comment between people. `personTyped`:
 * a person typed it into an existing chat, so the chat's wake rule may keep
 * it quiet (`postQuietPersonMessage`: a project chat without `@Eva`, or a
 * message for teammates only); agent and system sends and a new chat's first
 * message always run. A quiet message revives no retired coordinator. A
 * coordinator's message to its task is a task run: the scheduler sees it
 * pending, and a stall or error counts as a failed run it may retry. The first
 * message of a session that waits in To Do starts it (`startPendingSession`).
 */
export async function sendSessionChatMessage(
  ctx: MutationCtx,
  params: {
    context: SessionChatContext;
    userId: Id<"users">;
    content: string;
    displayContent?: string;
    annotation?: Infer<typeof previewAnnotationValidator>;
    settings: TurnSettings;
    personTyped: boolean;
    sentViaOrchestrator?: boolean;
    systemSender?: SystemSender;
    coordinatorLink?: CoordinatorLink;
  },
): Promise<Infer<typeof sendOutcomeValidator>> {
  const { chat, session } = params.context;
  await assertMayInstruct(ctx, session);
  const shownContent = params.displayContent ?? params.content;
  await touchUserActivity(ctx, sessionActivityRef(session), {
    source: "chat",
    userId: params.userId,
  });
  const mentionedIds = await notifyChatMentions(ctx, {
    content: shownContent,
    authorUserId: params.userId,
    surface: { kind: "session", session, chat },
  });
  await recordPersonChatPost(ctx, {
    parentId: chat._id,
    authorId: params.userId,
    mentionedIds,
  });
  const mayStayQuiet =
    params.personTyped &&
    params.systemSender === undefined &&
    params.sentViaOrchestrator !== true &&
    params.coordinatorLink === undefined;
  if (
    mayStayQuiet &&
    (await postQuietPersonMessage(ctx, {
      context: params.context,
      userId: params.userId,
      mentionedIds,
      row: {
        content: shownContent,
        attachmentStorageIds: params.settings.attachmentStorageIds,
        annotation: params.annotation,
      },
    }))
  ) {
    return "posted";
  }
  const revived = await reviveCoordinatorSession(ctx, session);
  await reopenDoneSession(ctx, revived);
  const routed = await routePersonChatMessage(ctx, {
    context: params.context,
    userId: turnUserId(session, params.userId),
    message: params.content,
    attachmentStorageIds: params.settings.attachmentStorageIds,
  });
  if (routed === "started") return "started";
  if (
    params.systemSender === undefined &&
    (await startPendingSession(ctx, session._id, params))
  ) {
    return "started";
  }
  const queuedId = await enqueueChatMessage(ctx, {
    ...params,
    taskRun:
      params.coordinatorLink?.direction === "to_task"
        ? { mode: "implementation" }
        : undefined,
  });
  await drainChatQueueQuietly(ctx, chat._id);
  if ((await ctx.db.get(queuedId)) === null) return "started";
  if (await takesInstantSend(ctx, params.context, params, queuedId)) {
    await sendInstantly(ctx, params.context, queuedId);
  }
  return "queued";
}

export function stickyTurnSettings(
  chat: Doc<"sessionChats">,
  model: Doc<"turns">["model"],
  attachmentStorageIds?: Id<"_storage">[],
): TurnSettings {
  return {
    model,
    ...launchTraitsFromStored(model, {
      reasoningLevel: chat.lastReasoningLevel,
      thinkingEnabled: chat.lastThinkingEnabled,
      use1mContext: chat.lastUse1mContext,
      fastMode: chat.lastFastMode,
    }),
    providerAccountId: chat.providerAccountId,
    attachmentStorageIds,
  };
}

export async function queueTaskRunMessage(
  ctx: MutationCtx,
  params: {
    context: SessionChatContext;
    userId: Id<"users">;
    content: string;
    displayContent: string;
    taskRun: NonNullable<Doc<"queuedMessages">["taskRun"]>;
    settings?: TurnSettings;
    attachmentStorageIds?: Id<"_storage">[];
    sentViaOrchestrator?: boolean;
    coordinatorLink?: CoordinatorLink;
  },
): Promise<void> {
  const { chat } = params.context;
  await enqueueChatMessage(ctx, {
    context: params.context,
    userId: params.userId,
    content: params.content,
    displayContent: params.displayContent,
    taskRun: params.taskRun,
    sentViaOrchestrator: params.sentViaOrchestrator,
    coordinatorLink: params.coordinatorLink,
    settings: {
      ...(params.settings ??
        stickyTurnSettings(chat, normalizeAIModel(chat.lastModel))),
      attachmentStorageIds: params.attachmentStorageIds,
    },
  });
  await drainChatQueueQuietly(ctx, chat._id);
}

export async function sendOwnerChatMessage(
  ctx: MutationCtx,
  params: {
    entity: OwnerEntity;
    userId: Id<"users">;
    content: string;
  },
): Promise<void> {
  const context = await ensureOwnerChat(ctx, params.entity);
  await sendSessionChatMessage(ctx, {
    context,
    userId: params.userId,
    content: params.content,
    settings: stickyTurnSettings(
      context.chat,
      normalizeAIModel(context.chat.lastModel),
    ),
    personTyped: false,
  });
}

export async function queueSystemChatMessage(
  ctx: MutationCtx,
  params: {
    context: SessionChatContext;
    userId: Id<"users">;
    content: string;
    displayContent?: string;
    settings: TurnSettings;
    sentViaOrchestrator?: boolean;
    systemSender?: SystemSender;
  },
): Promise<void> {
  await enqueueChatMessage(ctx, {
    ...params,
    sentViaOrchestrator: params.sentViaOrchestrator ?? true,
  });
  await drainChatQueueQuietly(ctx, params.context.chat._id);
}

export async function cancelChatExecution(
  ctx: MutationCtx,
  context: SessionChatContext,
  { holdQueue }: { holdQueue: boolean },
): Promise<void> {
  const { chat, session } = context;
  const cancelled = await cancelChatTurn(ctx, {
    id: chat._id,
    entity: chat,
    activeWorkflowId: () => openTurnWorkflowId(ctx, chat._id),
    streamingEntityId: sessionChatStreamingEntityId(chat._id),
    interrupt: async () => {
      if (usesChatDaemon(normalizeAIModel(chat.lastModel))) {
        await ctx.db.patch(chat._id, { cancelRequestedAt: Date.now() });
      } else {
        await scheduleChatRunnerKill(ctx, context);
      }
    },
    getLatest: () => ctx.db.get(chat._id),
  });
  if (!cancelled) return;

  const now = Date.now();
  const chatPatch: {
    pendingTurn?: undefined;
    syntheticTurnMessageId?: undefined;
    queueHeldAt?: number;
    updatedAt: number;
  } = { updatedAt: now };
  if (holdQueue) chatPatch.queueHeldAt = now;
  if (cancelled.clearsPendingTurn) chatPatch.pendingTurn = undefined;
  if (cancelled.cancelOwnsCurrentTurn) {
    chatPatch.syntheticTurnMessageId = undefined;
  }
  await ctx.db.patch(chat._id, chatPatch);
  if (holdQueue) await releaseRequestedSteers(ctx, chat._id);
  await drainSessionChatQueues(ctx, session._id, chat._id);
}

export const cancelSessionExecution = authMutation({
  args: { sessionId: v.id("sessions") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session) throw new Error("Session not found");
    if (!(await hasSessionAccess(ctx.db, session, ctx.userId)))
      throw new Error("Not authorized");
    const chat = await findMainChat(ctx.db, session._id);
    if (chat) {
      await cancelChatExecution(ctx, { chat, session }, { holdQueue: true });
    }
    return null;
  },
});
