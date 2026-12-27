import { toolErrorResult } from "@vvedantb/server";
import { computerRoom } from "@eva/shared/computers";
import { v, type ObjectType } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { internalQuery, type ActionCtx, type QueryCtx } from "../_generated/server";
import { askerInPerson, findOpenTurn } from "../_chat/turnStore";
import { chatCounts, computersOf } from "../_computers/access";
import { jsonValue, type JsonValue } from "../_jev/jsonValue";
import { isPrivateSession } from "../functions";
import { registerFlatTool, type EvaTool } from "./registry";

/**
 * Whether an agent works for the user now, and so may reach their private chats
 * and computers. An agent keeps the token of the person who started it, also when
 * it answers a teammate or a message from another agent. So in a shared chat, the
 * user must have asked in person.
 */
export const worksForUser = internalQuery({
  args: {
    sessionId: v.optional(v.string()),
    chatId: v.optional(v.string()),
    clerkUserId: v.string(),
  },
  returns: v.boolean(),
  handler: async (ctx, { sessionId: rawSessionId, chatId: rawChatId, clerkUserId }) => {
    const sessionId = ctx.db.normalizeId("sessions", rawSessionId ?? "");
    const chatId = ctx.db.normalizeId("sessionChats", rawChatId ?? "");
    const [session, turn] = await Promise.all([
      sessionId && ctx.db.get(sessionId),
      chatId ? findOpenTurn(ctx, chatId) : null,
    ]);
    const person = session && isPrivateSession(session) ? session.userId : askerInPerson(turn);
    return person !== undefined && (await ctx.db.get(person))?.clerkId === clerkUserId;
  },
});

async function sessionOf(ctx: QueryCtx, id: string): Promise<Doc<"sessions"> | null> {
  const sessionId = ctx.db.normalizeId("sessions", id);
  if (sessionId) return await ctx.db.get(sessionId);
  const chatId = ctx.db.normalizeId("sessionChats", id);
  if (chatId) {
    const chat = await ctx.db.get(chatId);
    return chat && (await ctx.db.get(chat.sessionId));
  }
  const questionId = ctx.db.normalizeId("pendingQuestions", id);
  if (questionId) {
    const question = await ctx.db.get(questionId);
    return question && (await sessionOf(ctx, question.entityId));
  }
  const messageId = ctx.db.normalizeId("messages", id) ?? ctx.db.normalizeId("queuedMessages", id);
  const message = messageId && (await ctx.db.get(messageId));
  return message && (await sessionOf(ctx, message.parentId));
}

const callerFields = {
  seesPrivate: v.boolean(),
  ownSessionId: v.optional(v.string()),
  ownRepoId: v.optional(v.string()),
};

/**
 * Whether an id is a private session, or a chat, message or question in one, that the
 * caller may not reach. A chat that works on a computer itself, and that computer's
 * entry, exist for no agent but the one in that chat, also when it works for the owner.
 */
export const namesHiddenChat = internalQuery({
  args: { ids: v.array(v.string()), ...callerFields },
  returns: v.boolean(),
  handler: async (ctx, { ids, seesPrivate, ownSessionId, ownRepoId }) => {
    const hidden = await Promise.all(
      ids.map(async (id) => {
        const repoId = ctx.db.normalizeId("githubRepos", id);
        if (repoId) return repoId !== ownRepoId && (await ctx.db.get(repoId))?.computerId !== undefined;
        const session = await sessionOf(ctx, id);
        if (session === null) return false;
        if (session.controlsComputer === true) return session._id !== ownSessionId;
        return !seesPrivate && isPrivateSession(session);
      }),
    );
    return hidden.includes(true);
  },
});

const LONGEST_ID = 64;

function stringsIn(value: JsonValue): string[] {
  if (typeof value === "string") return [value.trim()].filter((text) => text.length <= LONGEST_ID);
  if (value === null || typeof value !== "object") return [];
  return Object.values(value).flatMap(stringsIn);
}

/** The tools for an agent, for which the id of a chat that it may not reach does not exist. */
export function withoutHiddenChats(
  tools: EvaTool[],
  ctx: Pick<ActionCtx, "runQuery">,
  caller: ObjectType<typeof callerFields>,
): EvaTool[] {
  return tools.map((tool) => {
    const invoke = async (argsJson: string) => {
      const ids = [...new Set(stringsIn(jsonValue.parse(JSON.parse(argsJson))))];
      if (ids.length > 0 && (await ctx.runQuery(internal.mcp.privateChats.namesHiddenChat, { ids, ...caller }))) {
        return toolErrorResult(
          "Chat not found. An agent reaches a person's chats on their own computer, and Manager Ave, only when that person asked. No agent reaches a chat that works on the computer itself: only the person can write there.",
        );
      }
      return await tool.invoke(argsJson);
    };
    return {
      ...tool,
      invoke,
      registerFlat: (server) =>
        registerFlatTool(server, tool.name, tool.description, tool.inputShape, tool.alwaysLoad, (args) =>
          invoke(JSON.stringify(args)),
        ),
    };
  });
}

/** Finds one of the user's own computers with room for a new chat. */
export const findComputer = internalQuery({
  args: { computer: v.string(), userId: v.string(), now: v.number() },
  returns: v.union(
    v.object({ ok: v.literal(true), computerId: v.id("computers") }),
    v.object({ ok: v.literal(false), error: v.string() }),
  ),
  handler: async (
    ctx,
    { computer, userId: rawUserId, now },
  ): Promise<{ ok: true; computerId: Id<"computers"> } | { ok: false; error: string }> => {
    const userId = ctx.db.normalizeId("users", rawUserId);
    const own = userId ? await computersOf(ctx.db, userId) : [];
    const wanted = computer.trim();
    const matches = own.filter(
      ({ _id, name }) => _id === wanted || name.trim().toLowerCase() === wanted.toLowerCase(),
    );
    const [found] = matches;
    if (!found || matches.length > 1) {
      const choices = own.map(({ _id, name }) => `"${name}" (id ${_id})`).join(", ") || "(none)";
      return {
        ok: false,
        error: found
          ? `Several computers are named "${computer}". Pass one by id: ${choices}.`
          : `No computer "${computer}". The user's computers: ${choices}.`,
      };
    }
    const room = computerRoom({ ...found, ...(await chatCounts(ctx, found)) }, now);
    return room.kind === "open"
      ? { ok: true, computerId: found._id }
      : { ok: false, error: `"${found.name}" cannot take a new chat now: ${room.label}.` };
  },
});
