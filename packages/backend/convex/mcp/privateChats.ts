import { toolErrorResult } from "@vvedantb/server";
import { computerRoom } from "@eva/shared/computers";
import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { internalQuery, type ActionCtx, type QueryCtx } from "../_generated/server";
import { chatCounts, computersOf } from "../_computers/access";
import { jsonValue, type JsonValue } from "../_jev/jsonValue";
import { isPrivateSession } from "../functions";
import { registerFlatTool, type EvaTool } from "./registry";

/**
 * Whether an MCP caller in this session may reach the user's private chats and
 * computers. Teammates can write in a cloud chat and open its sandbox, and its
 * agent may then hold the user's own token. So only a private session may.
 */
export const isPrivateCaller = internalQuery({
  args: { sessionId: v.optional(v.string()), clerkUserId: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { sessionId: rawId, clerkUserId }) => {
    const sessionId = ctx.db.normalizeId("sessions", rawId ?? "");
    const session = sessionId ? await ctx.db.get(sessionId) : null;
    if (!session || !isPrivateSession(session)) return false;
    return (await ctx.db.get(session.userId))?.clerkId === clerkUserId;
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

/** Whether an id is a private session, or a chat, message or question in one. */
export const namesPrivateChat = internalQuery({
  args: { ids: v.array(v.string()) },
  returns: v.boolean(),
  handler: async (ctx, { ids }) => {
    const sessions = await Promise.all(ids.map((id) => sessionOf(ctx, id)));
    return sessions.some((session) => session !== null && isPrivateSession(session));
  },
});

const LONGEST_ID = 64;

function stringsIn(value: JsonValue): string[] {
  if (typeof value === "string") return [value.trim()].filter((text) => text.length <= LONGEST_ID);
  if (value === null || typeof value !== "object") return [];
  return Object.values(value).flatMap(stringsIn);
}

/** The tools for a caller that is not private: an id of a private chat does not exist for them. */
export function withoutPrivateChats(tools: EvaTool[], ctx: Pick<ActionCtx, "runQuery">): EvaTool[] {
  return tools.map((tool) => {
    const invoke = async (argsJson: string) => {
      const ids = [...new Set(stringsIn(jsonValue.parse(JSON.parse(argsJson))))];
      if (ids.length > 0 && (await ctx.runQuery(internal.mcp.privateChats.namesPrivateChat, { ids }))) {
        return toolErrorResult(
          "Chat not found. A chat on the user's own computer, and their Manager Ave, can be reached only from there or by the user.",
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
