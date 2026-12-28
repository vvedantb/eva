import { v, type Infer } from "convex/values";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { hasChatParentAccess, isPrivateSession } from "../functions";
import { authorDisplayName } from "../_mentions/mentionRecipients";
import { ASKS_VIA_EVA } from "../_mentions/asks";
import { matchTeammates } from "../_mentions/matchTeammates";
import { listRepoTeammates } from "../teamMembers";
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
    seesPrivate: v.optional(v.boolean()),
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
        if (hit.kind === "session" && !args.seesPrivate && isPrivateSession(hit.doc)) return null;
        if (hit.kind === "session" && hit.doc.controlsComputer === true) return null;
        const repoId = hit.doc.repoId;
        const projectId =
          hit.kind === "session" ? hit.doc.projectId : undefined;
        const [hasAccess, repo, project] = await Promise.all([
          hasChatParentAccess(ctx.db, hit.doc, userId),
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

const notifiedChatValidator = v.object({
  kind: mcpEntityKindValidator,
  id: v.string(),
});

async function notifiedChat(
  ctx: MutationCtx,
  chat: Infer<typeof notifiedChatValidator>,
): Promise<ChatHit | null> {
  if (chat.kind === "session") {
    const id = ctx.db.normalizeId("sessions", chat.id);
    const doc = id ? await ctx.db.get(id) : null;
    return doc ? { kind: "session", doc } : null;
  }
  const id = ctx.db.normalizeId("projects", chat.id);
  const doc = id ? await ctx.db.get(id) : null;
  return doc ? { kind: "project", doc } : null;
}

function chatLink(hit: ChatHit): {
  repoId: Id<"githubRepos">;
  sessionId?: Id<"sessions">;
  projectId?: Id<"projects">;
} {
  return hit.kind === "session"
    ? {
        repoId: hit.doc.repoId,
        sessionId: hit.doc._id,
        projectId: hit.doc.projectId,
      }
    : { repoId: hit.doc.repoId, projectId: hit.doc._id };
}

export const notifyUserFromAgent = internalMutation({
  args: {
    userId: v.string(),
    title: v.string(),
    message: v.optional(v.string()),
    urgency: notificationUrgencyValidator,
    needsDecision: v.boolean(),
    chat: v.optional(notifiedChatValidator),
  },
  returns: v.id("notifications"),
  handler: async (ctx, args) => {
    const userId = ctx.db.normalizeId("users", args.userId);
    if (!userId) throw new Error("Unknown user.");
    const hit = args.chat ? await notifiedChat(ctx, args.chat) : null;
    if (args.needsDecision && !hit) {
      throw new Error("Name the chat where the user can give their decision.");
    }
    return await createNotification(ctx, {
      userId,
      type: args.needsDecision ? "decision" : "system",
      title: args.title,
      message: args.message,
      urgency: args.needsDecision ? undefined : args.urgency,
      ...(hit ? chatLink(hit) : {}),
    });
  },
});

/**
 * Notifies teammates about a chat for the person who asked the agent to. It is
 * a `high` mention: it pushes, emails within a minute, and waits in the inbox
 * until the teammate answers the requester in that chat or dismisses it.
 */
export const notifyTeammatesFromAgent = internalMutation({
  args: {
    requesterId: v.string(),
    people: v.array(v.string()),
    title: v.string(),
    message: v.optional(v.string()),
    chat: notifiedChatValidator,
  },
  returns: v.union(
    v.object({ ok: v.literal(true), notified: v.array(v.string()) }),
    v.object({ ok: v.literal(false), error: v.string() }),
  ),
  handler: async (ctx, args) => {
    const requesterId = ctx.db.normalizeId("users", args.requesterId);
    if (!requesterId) throw new Error("Unknown user.");
    const hit = await notifiedChat(ctx, args.chat);
    if (!hit) return { ok: false as const, error: "That chat was not found." };
    if (hit.kind === "session" && hit.doc.workStatus === "draft") {
      return {
        ok: false as const,
        error:
          "Nobody was notified. That session is a draft, so only its creator can open it.",
      };
    }

    const teammates = (
      await listRepoTeammates(ctx.db, hit.doc.repoId, requesterId)
    ).filter((teammate) => teammate._id !== requesterId);
    const match = matchTeammates(teammates, args.people);
    if (!match.ok) return match;

    const requester = await authorDisplayName(ctx, requesterId);
    await Promise.all(
      match.userIds.map((userId) =>
        createNotification(ctx, {
          userId,
          type: "mention",
          title: `${requester}${ASKS_VIA_EVA}${args.title}`,
          message: args.message,
          urgency: "high",
          askedBy: requesterId,
          ...chatLink(hit),
        }),
      ),
    );
    return {
      ok: true as const,
      notified: await Promise.all(
        match.userIds.map((userId) => authorDisplayName(ctx, userId)),
      ),
    };
  },
});
