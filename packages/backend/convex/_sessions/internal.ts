import { internal } from "../_generated/api";
import { advanceDeploymentPoll, deploymentAttempt, pollObservation, POLL_INTERVAL_MS } from "../_deployment/poll";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { asWorkSession } from "./record";
import { v, type Infer } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import { DEFAULT_SESSION_TITLE, sessionValidator } from "./helpers";
import {
  prStateValidator,
  repoShaValidator,
} from "../validators";
import {
  detachPullRequest,
  findPrimaryPullRequest,
  findPullRequestByUrl,
  recordPullRequest,
  setPullRequestState,
} from "../_pullRequests/store";
import { isLivePrState } from "@eva/shared";
import {
  schedulePrTitleSync,
  syncPrTitleIfRenamed,
} from "../_github/prTitleSync";
import { isRestoring } from "./setupGate";
import { hasOpenChatTurn } from "../_chat/turnProjection";
import { findMainChat } from "../_sessionChats/helpers";
import { findEntitySession, isStandaloneSession } from "./owner";
import { newestChatRows } from "../_messages/taskEvents";

export const getInternal = internalQuery({
  args: { id: v.string() },
  returns: v.union(sessionValidator, v.null()),
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("sessions", args.id);
    if (!id) return null;
    return await ctx.db.get(id);
  },
});

/** A work session with its record (`asWorkSession`), or null. */
export const getWorkInternal = internalQuery({
  args: { id: v.id("sessions") },
  returns: v.union(sessionValidator, v.null()),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.id);
    return session ? asWorkSession(session) : null;
  },
});

export const getForEntityInternal = internalQuery({
  args: {
    entityKind: v.union(v.literal("session"), v.literal("project")),
    entityId: v.string(),
  },
  returns: v.union(sessionValidator, v.null()),
  handler: async (ctx, args) =>
    await findEntitySession(ctx.db, args.entityKind, args.entityId),
});

export const getBySandboxInternal = internalQuery({
  args: { sandboxId: v.string() },
  returns: v.union(sessionValidator, v.null()),
  handler: async (ctx, args) => {
    return await ctx.db
      .query("sessions")
      .withIndex("by_sandbox", (q) => q.eq("sandboxId", args.sandboxId))
      .first();
  },
});

export const updateDeploymentStatus = internalMutation({
  args: { ...deploymentAttempt, observation: pollObservation },
  returns: v.null(),
  handler: async (ctx, { observation, ...args }) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session) return null;
    const next = advanceDeploymentPoll(session, args, observation);
    if (!next) return null;
    if (
      session.deploymentPoll?.phase !== next.deploymentPoll.phase ||
      session.deploymentStatus !== next.deploymentStatus ||
      session.deploymentUrl !== next.deploymentUrl
    ) {
      await ctx.db.patch(args.sessionId, next);
    }
    if (next.deploymentPoll.phase === "polling") {
      await ctx.scheduler.runAfter(
        POLL_INTERVAL_MS,
        internal.taskWorkflowActions.pollSessionDeploymentStatus,
        { ...args, generation: next.deploymentPoll.generation, attempt: args.attempt + 1 },
      );
    }
    return null;
  },
});

export const recordSessionPr = internalMutation({
  args: {
    sessionId: v.id("sessions"),
    sessionRepoId: v.optional(v.id("sessionRepos")),
    repoId: v.id("githubRepos"),
    prUrl: v.string(),
    prState: prStateValidator,
    headBranch: v.string(),
    baseBranch: v.string(),
    title: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await recordPullRequest(ctx, {
      owner: {
        kind: "session",
        sessionId: args.sessionId,
        ...(args.sessionRepoId !== undefined
          ? { sessionRepoId: args.sessionRepoId }
          : {}),
      },
      repoId: args.repoId,
      prUrl: args.prUrl,
      state: args.prState,
      primary: args.sessionRepoId === undefined,
      origin: "eva",
      headBranch: args.headBranch,
      baseBranch: args.baseBranch,
      title: args.title,
    });
    if (args.sessionRepoId === undefined) {
      await syncPrTitleIfRenamed(ctx, {
        prUrl: args.prUrl,
        sentTitle: args.title,
      });
    }
    await ctx.db.patch(args.sessionId, { updatedAt: Date.now() });
    return null;
  },
});

export const setSessionPrState = internalMutation({
  args: {
    sessionId: v.id("sessions"),
    prUrl: v.string(),
    prState: prStateValidator,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await findPullRequestByUrl(ctx.db, args.prUrl);
    if (!row || !isLivePrState(row.state)) return null;
    await setPullRequestState(ctx, row, { state: args.prState });
    await ctx.db.patch(args.sessionId, { updatedAt: Date.now() });
    return null;
  },
});

export const detachForeignMergedPr = internalMutation({
  args: { pullRequestId: v.id("pullRequests") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.pullRequestId);
    if (!row || row.state !== "merged" || row.owner.kind !== "session") {
      return null;
    }
    await detachPullRequest(ctx, row);
    await ctx.db.patch(row.owner.sessionId, { updatedAt: Date.now() });
    return null;
  },
});

export const applyGeneratedTitle = internalMutation({
  args: {
    sessionId: v.id("sessions"),
    title: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session || !isStandaloneSession(session)) return null;
    if (session.title !== DEFAULT_SESSION_TITLE) return null;
    await ctx.db.patch(args.sessionId, {
      title: args.title,
      updatedAt: Date.now(),
    });
    return null;
  },
});

const TITLE_CONTEXT_MESSAGE_LIMIT = 200;

export const getTitleContext = internalQuery({
  args: { sessionId: v.id("sessions") },
  returns: v.union(
    v.object({
      title: v.string(),
      prUrl: v.optional(v.string()),
      repoId: v.id("githubRepos"),
      titleRegeneration: v.optional(v.object({ startedAt: v.number() })),
      messages: v.array(
        v.object({
          role: v.string(),
          content: v.string(),
          isSystemAlert: v.optional(v.boolean()),
        }),
      ),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session || !isStandaloneSession(session)) return null;
    const mainChat = await findMainChat(ctx.db, args.sessionId);
    const newestFirst = mainChat
      ? await newestChatRows(ctx.db, mainChat._id, TITLE_CONTEXT_MESSAGE_LIMIT)
      : [];
    return {
      title: session.title,
      prUrl: session.prUrl,
      repoId: session.repoId,
      titleRegeneration: session.titleRegeneration,
      messages: newestFirst.reverse().map((message) => ({
        role: message.role,
        content: message.content,
        isSystemAlert: message.isSystemAlert,
      })),
    };
  },
});

export const markTitleRegenerating = internalMutation({
  args: { sessionId: v.id("sessions"), startedAt: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(args.sessionId, {
      titleRegeneration: { startedAt: args.startedAt },
    });
    return null;
  },
});

/** Ends a regeneration. Its title applies only if nobody renamed the session meanwhile. */
export const applyRegeneratedTitle = internalMutation({
  args: {
    sessionId: v.id("sessions"),
    previousTitle: v.string(),
    title: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session) return null;
    const title = args.title?.trim();
    const shouldApply =
      title !== undefined &&
      title.length > 0 &&
      session.title === args.previousTitle &&
      title !== session.title &&
      title !== DEFAULT_SESSION_TITLE;
    await ctx.db.patch(args.sessionId, {
      titleRegeneration: undefined,
      ...(shouldApply ? { title, updatedAt: Date.now() } : {}),
    });
    const primaryPr = shouldApply
      ? await findPrimaryPullRequest(ctx.db, {
          kind: "session",
          sessionId: session._id,
        })
      : null;
    if (primaryPr && title !== undefined) {
      await schedulePrTitleSync(ctx, {
        repoId: primaryPr.repoId,
        prUrl: primaryPr.prUrl,
      });
    }
    return null;
  },
});

const revertContextValidator = v.union(
  v.object({
    status: v.literal("ok"),
    repoId: v.id("githubRepos"),
    sandboxId: v.string(),
    branchName: v.string(),
    beforeSha: v.string(),
    beforeShas: v.optional(v.array(repoShaValidator)),
    turnNumber: v.number(),
    chatId: v.id("sessionChats"),
  }),
  v.object({ status: v.literal("not_running"), repoId: v.id("githubRepos") }),
  v.object({ status: v.literal("turn_open"), repoId: v.id("githubRepos") }),
  v.object({ status: v.literal("sha_missing"), repoId: v.id("githubRepos") }),
  v.object({ status: v.literal("own_folder"), repoId: v.id("githubRepos") }),
);

type RevertContext = Infer<typeof revertContextValidator>;

export const getRevertContext = internalQuery({
  args: { sessionId: v.id("sessions"), messageId: v.string() },
  returns: revertContextValidator,
  handler: async (ctx, args): Promise<RevertContext> => {
    const session = await ctx.db.get(args.sessionId);
    if (!session) throw new Error("Session not found");
    const messageId = ctx.db.normalizeId("messages", args.messageId);
    const message = messageId === null ? null : await ctx.db.get(messageId);
    const chatId =
      message === null ? null : ctx.db.normalizeId("sessionChats", message.parentId);
    const chat = chatId === null ? null : await ctx.db.get(chatId);
    if (!message || !chat || chat.sessionId !== args.sessionId) {
      throw new Error("Message not found");
    }
    const repoId = session.repoId;
    if (session.ownFolder !== undefined) return { status: "own_folder", repoId };
    if (message.beforeSha === undefined || message.afterSha === undefined) {
      return { status: "sha_missing", repoId };
    }
    if (
      session.status !== "active" ||
      !session.sandboxId ||
      !session.branchName
    ) {
      return { status: "not_running", repoId };
    }
    if (await hasOpenChatTurn(ctx.db, args.sessionId)) {
      return { status: "turn_open", repoId };
    }
    const messages = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("messages")
        .withIndex("by_parent_and_role", (q) =>
          q.eq("parentId", chat._id).eq("role", "assistant"),
        )
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    const turnNumber = messages.filter(
      (row) =>
        row.role === "assistant" &&
        !row.isSystemAlert &&
        row.timestamp <= message.timestamp,
    ).length;
    return {
      status: "ok",
      repoId,
      sandboxId: session.sandboxId,
      branchName: session.branchName,
      beforeSha: message.beforeSha,
      beforeShas: message.beforeShas,
      turnNumber,
      chatId: chat._id,
    };
  },
});

const RESTORE_HOLD_BASE_MS = 60_000;
const RESTORE_HOLD_PER_REPO_MS = 2 * 60_000;

/**
 * Holds the session for a workspace restore: until `finishRestore`, no agent
 * takes a turn. Each repo can take two minutes, so the hold grows with
 * `repoCount`. False when a turn is already open or another restore runs.
 */
export const beginRestore = internalMutation({
  args: { sessionId: v.id("sessions"), repoCount: v.number() },
  returns: v.boolean(),
  handler: async (ctx, { sessionId, repoCount }) => {
    const session = await ctx.db.get(sessionId);
    if (!session || isRestoring(session)) return false;
    if (await hasOpenChatTurn(ctx.db, sessionId)) return false;
    await ctx.db.patch(sessionId, {
      restoringUntil:
        Date.now() + RESTORE_HOLD_BASE_MS + repoCount * RESTORE_HOLD_PER_REPO_MS,
    });
    return true;
  },
});

export const finishRestore = internalMutation({
  args: { sessionId: v.id("sessions") },
  returns: v.null(),
  handler: async (ctx, { sessionId }) => {
    if (await ctx.db.get(sessionId)) {
      await ctx.db.patch(sessionId, { restoringUntil: undefined });
    }
    return null;
  },
});
