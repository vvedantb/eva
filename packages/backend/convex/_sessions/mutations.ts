import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  authMutation,
  getRepoWithAccess,
  getSessionWithAccess,
  hasRepoAccess,
} from "../functions";
import { findWorkChat } from "./ownerState";
import { allocateNumId } from "../numId";
import {
  aiModelValidator,
  getAIModelProvider,
  reasoningLevelValidator,
} from "../validators";
import { workflow } from "../workflowManager";
import { resolveSessionBaseBranch } from "./baseBranch";
import { scheduleStuckStartExpiry } from "../_sandbox/transitions";
import {
  assertProviderAccountUsableBy,
  resolveDefaultProviderAccountId,
} from "../_userProviderAccounts/defaults";
import { schedulePrTitleSync } from "../_github/prTitleSync";
import { DEFAULT_SESSION_TITLE } from "./helpers";
import { groupSpawnedSession } from "./groupIntoProject";
import { notifyChatMentions } from "../_mentions/notifyChatMentions";
import { recordPersonChatPost } from "../chatReads";
import { archiveSession, unarchiveSession } from "./archive";
import { requestSessionSandboxStop } from "./sandbox";
import { findPrimaryPullRequest } from "../_pullRequests/store";
import { composerTraitFields } from "../_shared/composerTraits";
import { buildSessionBranchName } from "../_git/branchNames";
import {
  assertValidRepoGroupMembers,
  getRepoGroupForSession,
} from "../repoGroups";
import { insertSessionRepos } from "./repos";
import { insertSessionTask, syncSessionTaskTitle } from "./sessionTask";
import {
  archiveQuickTask,
  quickTaskOfSession,
  renameQuickTask,
  restoreQuickTask,
} from "./quickTaskSession";
import {
  assertStandaloneSession,
  ownedSessionOwnerValidator,
} from "./owner";
import { ensureOwnerChat } from "./ownedSession";
import { loadOwnerEntityWithAccess, ownerChatRefValidator } from "./queries";
import {
  ensureMainChat,
  getSessionChatWithAccess,
} from "../_sessionChats/helpers";

const createSessionArgs = v.object({
  repoId: v.id("githubRepos"),
  title: v.optional(v.string()),
  message: v.optional(v.string()),
  model: v.optional(aiModelValidator),
  reasoningLevel: v.optional(reasoningLevelValidator),
  thinkingEnabled: v.optional(v.boolean()),
  use1mContext: v.optional(v.boolean()),
  fastMode: v.optional(v.boolean()),
  providerAccountId: v.optional(
    v.union(v.id("userProviderAccounts"), v.null()),
  ),
  baseBranch: v.optional(v.string()),
  stackOnPrNumber: v.optional(v.number()),
  attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
  sentViaOrchestrator: v.optional(v.boolean()),
  linkedRepoIds: v.optional(v.array(v.id("githubRepos"))),
  repoGroupId: v.optional(v.id("repoGroups")),
  installDependencies: v.optional(v.boolean()),
  fromSessionId: v.optional(v.id("sessions")),
});

type CreateSessionArgs = Infer<typeof createSessionArgs>;

/** Internal-only: never accepted from clients, so nobody boots a chosen snapshot. */
export interface CreateSessionFork {
  sourceSessionId: Id<"sessions">;
  sourceSandboxId: string;
  restartSource: boolean;
}

/** Mutation context after `authMutation` injects the caller's user id. */
export type AuthMutationCtx = MutationCtx & { userId: Id<"users"> };

async function spawnSource(
  ctx: AuthMutationCtx,
  sourceId: Id<"sessions">,
): Promise<Doc<"sessions">> {
  const source = await ctx.db.get(sourceId);
  if (!source || !(await hasRepoAccess(ctx.db, source.repoId, ctx.userId))) {
    throw new Error("Source session not found");
  }
  return source;
}

/**
 * Shared session creation path: insert, branch, sandbox startup workflow, and
 * (optionally) the first queued message. Used by `chats.start` (the apps and
 * MCP `create_session`), forks and accepted session proposals.
 */
export async function createSession(
  ctx: AuthMutationCtx,
  args: CreateSessionArgs,
  fork?: CreateSessionFork,
): Promise<{ sessionId: Id<"sessions">; numId: number }> {
  const repo = await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
  const title = args.title?.trim() || DEFAULT_SESSION_TITLE;
  const baseBranch = resolveSessionBaseBranch(
    { baseBranch: args.baseBranch },
    repo,
  );
  const group =
    args.repoGroupId === undefined
      ? null
      : await getRepoGroupForSession(
          ctx.db,
          args.repoGroupId,
          args.repoId,
          ctx.userId,
        );
  const linkedRepoIds = args.linkedRepoIds ?? group?.linkedRepoIds ?? [];
  const linkedRepos: Array<Doc<"githubRepos">> = [];
  for (const linkedRepoId of linkedRepoIds) {
    linkedRepos.push(await getRepoWithAccess(ctx.db, linkedRepoId, ctx.userId));
  }
  if (linkedRepos.length > 0) {
    assertValidRepoGroupMembers(repo, linkedRepos);
  }
  const installDependencies =
    args.installDependencies ?? group?.installDependencies ?? true;
  const spawnedFrom =
    args.fromSessionId === undefined
      ? null
      : await spawnSource(ctx, args.fromSessionId);

  const numId = await allocateNumId(ctx.db, args.repoId, "sessions");
  const model = args.model ?? repo.defaultModel;
  const reasoningLevel = args.reasoningLevel ?? repo.defaultReasoningLevel;
  const thinkingEnabled = args.thinkingEnabled ?? repo.defaultThinkingEnabled;
  const use1mContext = args.use1mContext ?? repo.defaultUse1mContext;
  const fastMode = args.fastMode ?? repo.defaultFastMode;
  const providerAccountId =
    args.providerAccountId === undefined
      ? await resolveDefaultProviderAccountId(ctx.db, ctx.userId, model)
      : await assertProviderAccountUsableBy(
          ctx.db,
          args.providerAccountId,
          ctx.userId,
        );
  const taskId = await insertSessionTask(ctx, {
    title,
    repoId: args.repoId,
    createdBy: ctx.userId,
    baseBranch,
    status: "in_progress",
  });
  const sessionId = await ctx.db.insert("sessions", {
    repoId: args.repoId,
    userId: ctx.userId,
    title,
    owner: { kind: "standalone", taskId },
    status: "starting",
    sandboxStartAttempt: 1,
    createdBy: ctx.userId,
    updatedAt: Date.now(),
    numId,
    baseBranch,
    ...(args.stackOnPrNumber !== undefined
      ? { stackOnPrNumber: args.stackOnPrNumber }
      : {}),
    ...(fork
      ? {
          forkedFromSessionId: fork.sourceSessionId,
          forkSourceSandboxId: fork.sourceSandboxId,
          ...(fork.restartSource ? { forkRestartsSource: true } : {}),
        }
      : {}),
  });
  const branchName = buildSessionBranchName(sessionId);
  await ctx.db.patch(sessionId, { branchName });
  await ctx.db.patch(taskId, { branchName });
  const created = await ctx.db.get(sessionId);
  if (!created) throw new Error("Session was not created");
  const mainChat = await ensureMainChat(ctx, created, {
    providerAccountId,
    provider: getAIModelProvider(model),
    lastModel: model,
    ...composerTraitFields({
      reasoningLevel,
      thinkingEnabled,
      use1mContext,
      fastMode,
    }),
  });

  await insertSessionRepos(
    ctx,
    { sessionId, branchName },
    linkedRepos,
    installDependencies,
  );
  if (linkedRepos.length > 0 && args.repoGroupId !== undefined) {
    await ctx.db.patch(sessionId, { repoGroupId: args.repoGroupId });
  }

  await workflow.start(
    ctx,
    internal.sessionWorkflow.sessionSandboxStartupWorkflow,
    {
      sessionId,
      installationId: repo.installationId,
      repoOwner: repo.owner,
      repoName: repo.name,
      branchName,
      baseBranch,
      repoId: args.repoId,
      hasLinkedRepos: linkedRepos.length > 0,
      startAttempt: 1,
    },
  );
  await scheduleStuckStartExpiry(ctx, sessionId, 1);

  const content = args.message?.trim() ?? "";
  if (content) {
    if (!model) {
      throw new Error("model is required when queuing a message");
    }
    await ctx.db.insert("queuedMessages", {
      parentId: mainChat._id,
      content,
      createdAt: Date.now(),
      order: Date.now(),
      userId: ctx.userId,
      model,
      reasoningLevel,
      thinkingEnabled,
      use1mContext,
      fastMode,
      providerAccountId,
      attachmentStorageIds: args.attachmentStorageIds,
      sentViaOrchestrator: args.sentViaOrchestrator,
    });
    const session = await ctx.db.get(sessionId);
    if (session) {
      const mentionedIds = await notifyChatMentions(ctx, {
        content,
        authorUserId: ctx.userId,
        surface: { kind: "session", session },
      });
      await recordPersonChatPost(ctx, {
        parentId: mainChat._id,
        authorId: ctx.userId,
        mentionedIds,
      });
    }
    if (title === DEFAULT_SESSION_TITLE) {
      await ctx.scheduler.runAfter(0, internal.textGen.generateSessionTitle, {
        sessionId,
        message: content,
      });
    }
  }

  if (spawnedFrom) {
    await groupSpawnedSession(ctx, {
      source: spawnedFrom,
      spawnedId: sessionId,
      userId: ctx.userId,
    });
  }

  return { sessionId, numId };
}

/**
 * Posts the web's send-failure bubble (`annotationSend.ts`) into a chat: an
 * assistant row whose text starts with `Error: `. Every other message goes
 * through `chats.send`. Any other text is refused, so a repo member cannot
 * forge an agent reply in a teammate's chat.
 */
export const postSendError = authMutation({
  args: {
    chatId: v.id("sessionChats"),
    content: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (!args.content.startsWith("Error: ")) {
      throw new Error("Only user messages can be posted to this chat");
    }
    const { chat, session } = await getSessionChatWithAccess(
      ctx.db,
      args.chatId,
      ctx.userId,
    );
    await ctx.db.insert("messages", {
      parentId: chat._id,
      role: "assistant",
      content: args.content,
      timestamp: Date.now(),
      userId: ctx.userId,
    });
    const now = Date.now();
    await ctx.db.patch(chat._id, { updatedAt: now });
    await ctx.db.patch(session._id, { updatedAt: now });
    return null;
  },
});

/** Updates editable fields (title, branch) on a session. */
export const update = authMutation({
  args: {
    id: v.id("sessions"),
    title: v.optional(v.string()),
    branchName: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await getSessionWithAccess(ctx.db, args.id, ctx.userId);
    const quickTask = await quickTaskOfSession(ctx, session);
    if (quickTask) {
      if (args.title !== undefined) await renameQuickTask(ctx, quickTask, args.title);
      return null;
    }
    assertStandaloneSession(session, "be renamed");
    const updates: {
      title?: string;
      branchName?: string;
    } = {};
    if (args.title !== undefined) updates.title = args.title;
    if (args.branchName !== undefined) updates.branchName = args.branchName;
    await ctx.db.patch(args.id, updates);
    if (args.title !== undefined) {
      await syncSessionTaskTitle(ctx, session, args.title);
    }

    if (args.title !== undefined && args.title !== session.title) {
      const primaryPr = await findPrimaryPullRequest(ctx.db, {
        kind: "session",
        sessionId: session._id,
      });
      if (primaryPr) {
        await schedulePrTitleSync(ctx, {
          repoId: primaryPr.repoId,
          prUrl: primaryPr.prUrl,
          title: args.title,
        });
      }
    }
    return null;
  },
});

/**
 * Marks a standalone session done: the sandbox stops and goes to cold
 * storage, and the 48h delete grace starts. Its PRs stay as they are, so an
 * open PR can still merge. The task record becomes Done, or Cancelled when
 * the session has no PR or its PR closed (`finishedSessionTaskStatus`). A
 * quick task's session finishes its task instead.
 */
export const markDone = authMutation({
  args: { id: v.id("sessions") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await getSessionWithAccess(ctx.db, args.id, ctx.userId);
    const quickTask = await quickTaskOfSession(ctx, session);
    if (quickTask) {
      await archiveQuickTask(ctx, quickTask);
      return null;
    }
    assertStandaloneSession(session, "be marked done on its own");
    if (session.sandboxId) await requestSessionSandboxStop(ctx, session._id);
    const fresh = await ctx.db.get(session._id);
    if (!fresh) return null;
    if (fresh.sandboxId) {
      await ctx.scheduler.runAfter(0, internal.sandbox.archiveSandbox, {
        sandboxId: fresh.sandboxId,
        repoId: fresh.repoId,
      });
    }
    await ctx.db.patch(fresh._id, { status: "closed" });
    await archiveSession(ctx, fresh);
    return null;
  },
});

/**
 * Prototype (flag `reviewComments`): marks a standalone session ready for
 * review, or ends the review. While it is in review, a person's message
 * without `@Eva` is a quiet comment (`routePersonChatMessage`).
 */
export const setInReview = authMutation({
  args: { id: v.id("sessions"), inReview: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await getSessionWithAccess(ctx.db, args.id, ctx.userId);
    assertStandaloneSession(session, "go to review");
    await ctx.db.patch(session._id, {
      reviewStartedAt: args.inReview ? Date.now() : undefined,
    });
    return null;
  },
});

/**
 * A task's or project's session and the chat it talks in (`getOwnedWithSeed`),
 * created on first use. The owner's chat and sandbox panels call this before
 * their first send or Start when `getOwnedWithSeed` is still null. Anyone
 * with access to the owner may create it.
 */
export const ensureOwned = authMutation({
  args: { owner: ownedSessionOwnerValidator },
  returns: ownerChatRefValidator,
  handler: async (ctx, args) => {
    const entity = await loadOwnerEntityWithAccess(
      ctx.db,
      args.owner,
      ctx.userId,
    );
    if (!entity) throw new Error(`${args.owner.kind} not found`);
    const existing = await findWorkChat(ctx.db, entity);
    if (existing) {
      return { sessionId: existing.session._id, chatId: existing.chat._id };
    }
    const { session, chat } = await ensureOwnerChat(ctx, entity);
    return { sessionId: session._id, chatId: chat._id };
  },
});

/**
 * Reopens a done session (the Undo on Mark done, or Reopen in its menu): it
 * is live again and its task record goes back to In progress or Code review.
 * A message to a done session reopens it too (`openSessionChatTurn`).
 */
export const reopen = authMutation({
  args: { id: v.id("sessions") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await getSessionWithAccess(ctx.db, args.id, ctx.userId);
    const quickTask = await quickTaskOfSession(ctx, session);
    if (quickTask) {
      await restoreQuickTask(ctx, quickTask);
      return null;
    }
    assertStandaloneSession(session, "be reopened on its own");
    await unarchiveSession(ctx, args.id, { touch: false });
    return null;
  },
});

/** Stores or updates the plan content for a session. */
export const updatePlanContent = authMutation({
  args: {
    id: v.id("sessions"),
    planContent: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await getSessionWithAccess(ctx.db, args.id, ctx.userId);
    await ctx.db.patch(args.id, {
      planContent: args.planContent,
      updatedAt: Date.now(),
    });
    return null;
  },
});
