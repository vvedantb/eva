import { v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  type QueryCtx,
} from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { hasRepoAccess } from "../functions";
import { findMainChat } from "../_sessionChats/helpers";
import { entityVisible } from "../numId";
import { createNotification } from "../notifications";
import { notificationUrgencyValidator } from "../validators";
import { mcpEntityKindValidator } from "./queries";

const PENDING_SCAN_LIMIT = 500;

type ChatHit =
  | { kind: "session"; doc: Doc<"sessions"> }
  | { kind: "project"; doc: Doc<"projects"> };

async function findChat(ctx: QueryCtx, id: string): Promise<ChatHit | null> {
  const chatId = ctx.db.normalizeId("sessionChats", id);
  const sessionId =
    chatId !== null
      ? ((await ctx.db.get(chatId))?.sessionId ?? null)
      : ctx.db.normalizeId("sessions", id);
  if (sessionId) {
    const doc = entityVisible(await ctx.db.get(sessionId));
    return doc ? { kind: "session", doc } : null;
  }
  if (chatId) return null;
  const projectId = ctx.db.normalizeId("projects", id);
  if (projectId) {
    const doc = await ctx.db.get(projectId);
    return doc ? { kind: "project", doc } : null;
  }
  return null;
}

async function questionEntityIds(
  ctx: QueryCtx,
  entityId: string,
): Promise<string[]> {
  const sessionId = ctx.db.normalizeId("sessions", entityId);
  if (!sessionId) return [entityId];
  const chat = await findMainChat(ctx.db, sessionId);
  return chat ? [String(chat._id)] : [];
}

export const listPendingQuestionsForUser = internalQuery({
  args: {
    userId: v.string(),
    entityId: v.optional(v.string()),
    questionId: v.optional(v.string()),
  },
  returns: v.array(
    v.object({
      questionId: v.id("pendingQuestions"),
      toolUseId: v.string(),
      payload: v.string(),
      createdAt: v.number(),
      entityId: v.string(),
      kind: mcpEntityKindValidator,
      numId: v.optional(v.number()),
      projectNumId: v.optional(v.number()),
      title: v.string(),
      repoOwner: v.string(),
      repoName: v.string(),
      repoRootDirectory: v.optional(v.string()),
    }),
  ),
  handler: async (ctx, args) => {
    const userId = ctx.db.normalizeId("users", args.userId);
    if (!userId) return [];

    let rows: Doc<"pendingQuestions">[];
    if (args.questionId !== undefined) {
      const questionId = ctx.db.normalizeId("pendingQuestions", args.questionId);
      const row = questionId ? await ctx.db.get(questionId) : null;
      rows = row ? [row] : [];
    } else if (args.entityId !== undefined) {
      const entityIds = await questionEntityIds(ctx, args.entityId);
      const perEntity = await Promise.all(
        entityIds.map((entityId) =>
          ctx.db
            .query("pendingQuestions")
            .withIndex("by_entity", (q) => q.eq("entityId", entityId))
            .take(PENDING_SCAN_LIMIT),
        ),
      );
      rows = perEntity.flat();
    } else {
      rows = await ctx.db.query("pendingQuestions").take(PENDING_SCAN_LIMIT);
    }

    const result = [];
    const resolved = await Promise.all(
      rows.map(async (row) => {
        if (row.answer !== undefined) return null;
        const hit = await findChat(ctx, row.entityId);
        if (!hit) return null;
        const repoId = hit.doc.repoId;
        const projectId =
          hit.kind === "session" ? hit.doc.projectId : undefined;
        const [hasAccess, repo, project] = await Promise.all([
          hasRepoAccess(ctx.db, repoId, userId),
          ctx.db.get(repoId),
          projectId === undefined ? null : ctx.db.get(projectId),
        ]);
        return hasAccess && repo
          ? { row, hit, repo, projectNumId: project?.numId }
          : null;
      }),
    );
    for (const entry of resolved) {
      if (entry === null) continue;
      const { row, hit, repo, projectNumId } = entry;
      result.push({
        questionId: row._id,
        toolUseId: row.toolUseId,
        payload: row.payload,
        createdAt: row.createdAt,
        entityId: row.entityId,
        kind: hit.kind,
        numId: hit.doc.numId,
        projectNumId,
        title: hit.doc.title,
        repoOwner: repo.owner,
        repoName: repo.name,
        repoRootDirectory: repo.rootDirectory,
      });
    }
    return result.sort((a, b) => a.createdAt - b.createdAt);
  },
});

export const notifyUserFromAgent = internalMutation({
  args: {
    userId: v.string(),
    title: v.string(),
    message: v.optional(v.string()),
    urgency: notificationUrgencyValidator,
    chat: v.optional(
      v.object({ kind: mcpEntityKindValidator, id: v.string() }),
    ),
  },
  returns: v.id("notifications"),
  handler: async (ctx, args) => {
    const userId = ctx.db.normalizeId("users", args.userId);
    if (!userId) throw new Error("Unknown user.");
    const link: {
      repoId?: Id<"githubRepos">;
      sessionId?: Id<"sessions">;
      projectId?: Id<"projects">;
    } = {};
    const chat = args.chat;
    if (chat?.kind === "session") {
      const sessionId = ctx.db.normalizeId("sessions", chat.id);
      const session = sessionId ? await ctx.db.get(sessionId) : null;
      if (session) {
        link.repoId = session.repoId;
        link.sessionId = session._id;
        link.projectId = session.projectId;
      }
    } else if (chat?.kind === "project") {
      const projectId = ctx.db.normalizeId("projects", chat.id);
      const project = projectId ? await ctx.db.get(projectId) : null;
      if (project) {
        link.repoId = project.repoId;
        link.projectId = project._id;
      }
    }

    return await createNotification(ctx, {
      userId,
      type: "system",
      title: args.title,
      message: args.message,
      urgency: args.urgency,
      ...link,
    });
  },
});
