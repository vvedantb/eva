import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import {
  getSessionWithAccess,
  internalAuthMutation,
  internalAuthQuery,
} from "../functions";
import { sessionStatusValidator } from "../validators";
import { hasOpenChatTurn } from "../_chat/turnProjection";
import { findMainChat, type ChatSettingsSource } from "../_sessionChats/helpers";
import { createSession } from "./mutations";
import { requestSessionSandboxStart } from "./sandbox";
import { isSessionArchived } from "./archive";
import { assertStandaloneSession } from "./owner";

export const getForkSource = internalAuthQuery({
  args: { sessionId: v.id("sessions") },
  returns: v.object({
    repoId: v.id("githubRepos"),
    repo: v.object({
      owner: v.string(),
      name: v.string(),
      installationId: v.number(),
    }),
    branchName: v.optional(v.string()),
    sandboxId: v.optional(v.string()),
    status: sessionStatusValidator,
    hasOpenTurn: v.boolean(),
    ownFolder: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const session = await getSessionWithAccess(
      ctx.db,
      args.sessionId,
      ctx.userId,
    );
    assertStandaloneSession(session, "be forked");
    const repo = await ctx.db.get(session.repoId);
    if (!repo) throw new Error("Repository not found");
    return {
      repoId: session.repoId,
      repo: {
        owner: repo.owner,
        name: repo.name,
        installationId: repo.installationId,
      },
      branchName: session.branchName,
      sandboxId: session.sandboxId,
      status: session.status,
      hasOpenTurn: await hasOpenChatTurn(ctx.db, args.sessionId),
      ownFolder: session.ownFolder !== undefined,
    };
  },
});

export const createForkedSession = internalAuthMutation({
  args: {
    sourceSessionId: v.id("sessions"),
    sourceSandboxId: v.optional(v.string()),
    restartSource: v.boolean(),
    stackOnSource: v.boolean(),
  },
  returns: v.object({ sessionId: v.id("sessions"), numId: v.number() }),
  handler: async (ctx, args) => {
    const source = await getSessionWithAccess(
      ctx.db,
      args.sourceSessionId,
      ctx.userId,
    );
    assertStandaloneSession(source, "be forked");
    const linkedRepos = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("sessionRepos")
        .withIndex("by_session", (q) => q.eq("sessionId", args.sourceSessionId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    const repoGroup = source.repoGroupId
      ? await ctx.db.get(source.repoGroupId)
      : null;
    const picks: ChatSettingsSource =
      (await findMainChat(ctx.db, source._id)) ?? {};
    const { sessionId, numId } = await createSession(
      ctx,
      {
        repoId: source.repoId,
        computerId: source.computerId,
        ownFolder: source.ownFolder,
        title: `Fork · ${source.title}`,
        model: picks.lastModel,
        reasoningLevel: picks.lastReasoningLevel,
        thinkingEnabled: picks.lastThinkingEnabled,
        use1mContext: picks.lastUse1mContext,
        fastMode: picks.lastFastMode,
        baseBranch:
          args.stackOnSource && source.branchName
            ? source.branchName
            : source.baseBranch,
        linkedRepoIds: linkedRepos.map((row) => row.repoId),
        ...(repoGroup ? { repoGroupId: repoGroup._id } : {}),
        installDependencies: linkedRepos.every((row) => row.installDependencies),
      },
      {
        sourceSessionId: args.sourceSessionId,
        sourceSandboxId: args.sourceSandboxId,
        restartSource: args.restartSource,
      },
    );
    await ctx.db.patch(sessionId, {
      ...(source.planContent !== undefined
        ? { planContent: source.planContent }
        : {}),
      ...(source.lastInteractionMode !== undefined
        ? { lastInteractionMode: source.lastInteractionMode }
        : {}),
    });
    const mainChat = await findMainChat(ctx.db, sessionId);
    if (!mainChat) throw new Error("Fork main chat not found");
    await ctx.db.insert("messages", {
      parentId: mainChat._id,
      role: "assistant",
      content:
        source.numId === undefined
          ? `Forked from ${source.title}`
          : `Forked from session #${source.numId} · ${source.title}`,
      timestamp: Date.now(),
      isSystemAlert: true,
    });
    return { sessionId, numId };
  },
});

export const settleForkSource = internalMutation({
  args: { sessionId: v.id("sessions"), sourceGone: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const fork = await ctx.db.get(args.sessionId);
    if (!fork) return null;
    if (fork.forkRestartsSource && fork.forkedFromSessionId) {
      const source = await ctx.db.get(fork.forkedFromSessionId);
      if (source && source.status === "closed" && source.sandboxId && !isSessionArchived(source)) {
        await requestSessionSandboxStart(ctx, source);
      }
    }
    await ctx.db.patch(args.sessionId, {
      forkRestartsSource: undefined,
      ...(args.sourceGone ? { forkSourceSandboxId: undefined } : {}),
    });
    return null;
  },
});
