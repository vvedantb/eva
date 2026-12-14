import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { syncSessionTaskTitle } from "./sessionTask";
import { v, type Infer } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import { DEFAULT_SESSION_TITLE, sessionValidator } from "./helpers";
import {
  deploymentStatusValidator,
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
import { notifyIfSessionPrsSettled } from "./prSettled";
import {
  IDLE_TITLE_REGENERATION,
  canStartTitleRegeneration,
  ownsTitleRegeneration,
  startTitleRegenerationPatch,
} from "./titleRegeneration";
import {
  isCurrentDeploymentPoll,
  nextDeploymentStatus,
} from "./deploymentState";
import { schedulePrTitleSync } from "../_github/prTitleSync";
import { hasOpenChatTurn } from "../_chat/turnProjection";
import { findMainChat } from "../_sessionChats/helpers";
import {
  findEntitySession,
  isStandaloneSession,
  sessionOwnerTaskId,
} from "./owner";

/** Retrieves a session by ID for internal use (no auth check). */
export const getInternal = internalQuery({
  args: { id: v.string() },
  returns: v.union(sessionValidator, v.null()),
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("sessions", args.id);
    if (!id) return null;
    return await ctx.db.get(id);
  },
});

/** The session holding an MCP entity's sandbox (`findEntitySession`). */
export const getForEntityInternal = internalQuery({
  args: {
    entityKind: v.union(
      v.literal("session"),
      v.literal("task"),
      v.literal("project"),
    ),
    entityId: v.string(),
  },
  returns: v.union(sessionValidator, v.null()),
  handler: async (ctx, args) =>
    await findEntitySession(ctx.db, args.entityKind, args.entityId),
});

/** Session owning a sandbox — preview recovery relaunches services through it. */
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

/**
 * Applies one deployment poll result. Returns false when a newer push owns
 * the status, so the stale chain stops polling.
 */
export const updateDeploymentStatus = internalMutation({
  args: {
    sessionId: v.id("sessions"),
    deploymentStatus: v.union(deploymentStatusValidator, v.literal("gave_up")),
    deploymentUrl: v.optional(v.string()),
    generation: v.optional(v.number()),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session) return false;
    if (
      !isCurrentDeploymentPoll(
        session.deploymentPollGeneration,
        args.generation,
      )
    ) {
      return false;
    }
    await ctx.db.patch(args.sessionId, {
      deploymentStatus: nextDeploymentStatus(
        session.deploymentStatus,
        args.deploymentStatus === "gave_up"
          ? { kind: "gave_up" }
          : { kind: "poll", status: args.deploymentStatus },
      ),
      ...(args.deploymentUrl !== undefined && {
        deploymentUrl: args.deploymentUrl,
      }),
    });
    return true;
  },
});

/**
 * Records a PR Eva opened for this session (the primary repo's draft, or one
 * linked repo's), then re-checks the archive rule against every PR it holds.
 */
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
    const session = await ctx.db.get(args.sessionId);
    const ownerTaskId = session ? sessionOwnerTaskId(session) : undefined;
    await recordPullRequest(ctx, {
      owner:
        ownerTaskId !== undefined && args.sessionRepoId === undefined
          ? { kind: "task", taskId: ownerTaskId }
          : {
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
    await ctx.db.patch(args.sessionId, { updatedAt: Date.now() });
    return null;
  },
});

/** Sets one of the session's PRs to a new state; tells the owner when its last live PR settles. */
export const setSessionPrState = internalMutation({
  args: {
    sessionId: v.id("sessions"),
    prUrl: v.string(),
    prState: prStateValidator,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await findPullRequestByUrl(ctx.db, args.prUrl);
    if (!row) return null;
    await setPullRequestState(ctx, row, { state: args.prState });
    await ctx.db.patch(args.sessionId, { updatedAt: Date.now() });
    await notifyIfSessionPrsSettled(ctx, args.sessionId, row.state);
    return null;
  },
});

/**
 * Detaches a foreign-auto-merged PR from its session so the session stays
 * writable. No-op when the row has since moved on from merged.
 */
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

/**
 * Applies an LLM-generated session title only while the placeholder remains.
 * Manual renames (anything other than DEFAULT_SESSION_TITLE) are never overwritten.
 */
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
    await syncSessionTaskTitle(ctx, session, args.title);
    return null;
  },
});

const TITLE_CONTEXT_MESSAGE_LIMIT = 200;

/**
 * Everything `textGen.regenerateSessionTitle` needs to re-title a session:
 * the current title, PR link (for title sync) and the recent conversation in
 * chronological order. Role/content only — the digest does the trimming.
 */
export const getTitleContext = internalQuery({
  args: { sessionId: v.id("sessions") },
  returns: v.union(
    v.object({
      title: v.string(),
      prUrl: v.optional(v.string()),
      repoId: v.id("githubRepos"),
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
      ? await ctx.db
          .query("messages")
          .withIndex("by_parent", (q) => q.eq("parentId", mainChat._id))
          .order("desc")
          .take(TITLE_CONTEXT_MESSAGE_LIMIT)
      : [];
    return {
      title: session.title,
      prUrl: session.prUrl,
      repoId: session.repoId,
      messages: newestFirst.reverse().map((message) => ({
        role: message.role,
        content: message.content,
        isSystemAlert: message.isSystemAlert,
      })),
    };
  },
});

/**
 * Starts a title regeneration unless one is already running: check and set in
 * one transaction, so two clicks cannot both run. Returns false when busy.
 */
export const markTitleRegenerating = internalMutation({
  args: { sessionId: v.id("sessions"), token: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session) return false;
    const now = Date.now();
    if (!canStartTitleRegeneration(session, now)) return false;
    await ctx.db.patch(
      args.sessionId,
      startTitleRegenerationPatch(args.token, now),
    );
    return true;
  },
});

/**
 * Finishes the title regeneration that holds `token`: clears the in-progress
 * flag and applies the new title only when the model produced something
 * usable that differs from the current one, mirroring `sessions.update` by
 * syncing a linked PR. A run that lost its hold (it went stale and another
 * started) changes nothing.
 */
export const applyRegeneratedTitle = internalMutation({
  args: {
    sessionId: v.id("sessions"),
    token: v.string(),
    title: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session || !ownsTitleRegeneration(session, args.token)) return null;
    const title = args.title?.trim();
    const shouldApply =
      title !== undefined &&
      title.length > 0 &&
      title !== session.title &&
      title !== DEFAULT_SESSION_TITLE;
    await ctx.db.patch(args.sessionId, {
      ...IDLE_TITLE_REGENERATION,
      ...(shouldApply ? { title, updatedAt: Date.now() } : {}),
    });
    if (shouldApply) await syncSessionTaskTitle(ctx, session, title);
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
        title,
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
