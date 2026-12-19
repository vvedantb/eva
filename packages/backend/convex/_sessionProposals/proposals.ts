import { sessionIdOfTask, sessionProjectRef } from "../_sessions/record";
import { LIST_LIMIT } from "../_shared/readLimits";
import { v, type Infer } from "convex/values";
import { internalMutation } from "../_generated/server";
import type { DatabaseReader } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import {
  assertMessageParentAccess,
  authMutation,
  authQuery,
} from "../functions";
import { messageFields, sessionProposalFields } from "../validators";
import { latestChatMessageId, liveChatParentId, resolveChatParent } from "../_chat/chatParent";
import { chatEntityKindValidator } from "../_validators/enums";
import { createSession } from "../_sessions/mutations";

const proposalValidator = v.object({
  _id: v.id("sessionProposals"),
  _creationTime: v.number(),
  ...sessionProposalFields,
});

function doItHereReply(title: string): string {
  return `Do it here, in this chat: ${title}`;
}

async function isProjectChat(
  db: DatabaseReader,
  entityKind: Infer<typeof chatEntityKindValidator>,
  entityId: string,
): Promise<boolean> {
  if (entityKind === "project") return true;
  const taskId = db.normalizeId("agentTasks", entityId);
  const sessionId =
    db.normalizeId("sessions", entityId) ??
    (taskId ? await sessionIdOfTask(db, taskId) : undefined);
  const session = sessionId ? await db.get(sessionId) : null;
  return session !== null && sessionProjectRef(session) !== undefined;
}

/** Old shape until tasksIntoSessions runs: a task id resolves to its session. */
export const create = internalMutation({
  args: {
    entityKind: chatEntityKindValidator,
    entityId: v.string(),
    repoId: sessionProposalFields.repoId,
    title: sessionProposalFields.title,
    reason: sessionProposalFields.reason,
    brief: sessionProposalFields.brief,
  },
  returns: v.union(v.id("sessionProposals"), v.null()),
  handler: async (ctx, { entityKind, entityId, ...fields }) => {
    const parentId = await resolveChatParent(ctx.db, entityKind, entityId);
    if (!parentId) return null;
    if (await isProjectChat(ctx.db, entityKind, entityId)) {
      throw new Error(
        "Project chats cannot propose sessions. Add the work as a task instead.",
      );
    }
    const messageId = await latestChatMessageId(ctx.db, parentId);
    return await ctx.db.insert("sessionProposals", {
      ...fields,
      parentId,
      ...(messageId ? { messageId } : {}),
      status: "pending",
      createdAt: Date.now(),
    });
  },
});

export const listByParent = authQuery({
  args: { parentId: messageFields.parentId },
  returns: v.array(proposalValidator),
  handler: async (ctx, args) => {
    await assertMessageParentAccess(ctx.db, args.parentId, ctx.userId);
    return await ctx.db
      .query("sessionProposals")
      .withIndex("by_parent", (q) => q.eq("parentId", args.parentId))
      .take(LIST_LIMIT);
  },
});

async function pendingProposal(
  db: DatabaseReader,
  proposalId: Id<"sessionProposals">,
  userId: Id<"users">,
): Promise<Doc<"sessionProposals">> {
  const proposal = await db.get(proposalId);
  const parentId = proposal && liveChatParentId(db, proposal.parentId);
  if (!proposal || parentId === null) throw new Error("This proposal no longer exists.");
  await assertMessageParentAccess(db, parentId, userId);
  if (proposal.status !== "pending") {
    throw new Error("This proposal was already answered.");
  }
  return proposal;
}

export const start = authMutation({
  args: { proposalId: v.id("sessionProposals") },
  returns: v.object({ sessionId: v.id("sessions"), numId: v.number() }),
  handler: async (ctx, args) => {
    const proposal = await pendingProposal(
      ctx.db,
      args.proposalId,
      ctx.userId,
    );
    const created = await createSession(ctx, {
      repoId: proposal.repoId,
      title: proposal.title,
      message: proposal.brief,
    });
    await ctx.db.patch(proposal._id, {
      status: "started",
      sessionId: created.sessionId,
      sessionNumId: created.numId,
      answeredAt: Date.now(),
    });
    return created;
  },
});

export const keepHere = authMutation({
  args: { proposalId: v.id("sessionProposals") },
  returns: v.object({ reply: v.string() }),
  handler: async (ctx, args) => {
    const proposal = await pendingProposal(
      ctx.db,
      args.proposalId,
      ctx.userId,
    );
    await ctx.db.patch(proposal._id, {
      status: "here",
      answeredAt: Date.now(),
    });
    return { reply: doItHereReply(proposal.title) };
  },
});
