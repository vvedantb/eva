import { v } from "convex/values";
import { Presence } from "@convex-dev/presence";
import { userDisplayName } from "@eva/shared/userInitials";
import { components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { previewCommentsTokenCaller } from "./_auth/previewCommentsToken";
import { cursorColor, cursorData, cursorFields } from "./_presence/cursor";
import { loadSessionChat } from "./_sessionChats/helpers";
import { hasRepoAccess, normalizeIdOrThrow } from "./functions";

const presence = new Presence(components.presence);

const HEARTBEAT_MS = 10_000;
const MAX_VIEWERS = 20;
const MAX_PAGE_LENGTH = 1_000;

function viewersRoom(chatId: Id<"sessionChats">): string {
  return `preview:${chatId}`;
}

function pageRoom(chatId: Id<"sessionChats">, page: string): string {
  return `preview-cursor:${chatId}:${page.slice(0, MAX_PAGE_LENGTH)}`;
}

async function viewerOf(ctx: QueryCtx | MutationCtx, token: string) {
  const caller = await previewCommentsTokenCaller(ctx.db, token);
  if (!caller) return null;
  const chat = await loadSessionChat(ctx.db, caller.chatId);
  if (!chat || !(await hasRepoAccess(ctx.db, chat.session.repoId, caller.userId))) {
    return null;
  }
  return caller;
}

/** `presence.heartbeat` for a direct preview link. `roomId` is the page's path. */
export const heartbeatByToken = mutation({
  args: { token: v.string(), roomId: v.string(), sessionId: v.string() },
  returns: v.object({ roomToken: v.string(), sessionToken: v.string() }),
  handler: async (ctx, { token, roomId, sessionId }) => {
    const viewer = await viewerOf(ctx, token);
    if (!viewer) return { roomToken: "", sessionToken: "" };
    return await presence.heartbeat(
      ctx,
      pageRoom(viewer.chatId, roomId),
      viewer.userId,
      sessionId,
      HEARTBEAT_MS,
    );
  },
});

/** `presence.list` for a direct preview link: everyone on the page but the caller. */
export const listByToken = query({
  args: { token: v.string(), roomToken: v.string() },
  handler: async (ctx, { token, roomToken }) => {
    const viewer = await viewerOf(ctx, token);
    if (!viewer) return [];
    const members = await presence.list(ctx, roomToken);
    return members.filter((member) => member.userId !== viewer.userId);
  },
});

/** `presence.disconnect` for a direct preview link. */
export const disconnectByToken = mutation({
  args: { token: v.string(), sessionToken: v.string() },
  returns: v.null(),
  handler: async (ctx, { token, sessionToken }) => {
    if (await viewerOf(ctx, token)) await presence.disconnect(ctx, sessionToken);
    return null;
  },
});

/** `presence.updateCursor` for a direct preview link. `roomId` is the page's path. */
export const updateCursorByToken = mutation({
  args: { token: v.string(), roomId: v.string(), ...cursorFields },
  returns: v.null(),
  handler: async (ctx, { token, roomId, ...cursor }) => {
    const viewer = await viewerOf(ctx, token);
    const user = viewer && (await ctx.db.get(viewer.userId));
    if (!user) return null;
    await presence.updateRoomUser(
      ctx,
      pageRoom(viewer.chatId, roomId),
      user._id,
      cursorData(user, cursor),
    );
    return null;
  },
});

/** Marks a direct link's viewer online in the chat's preview and lists the others there. */
export const viewersForUser = internalMutation({
  args: { userId: v.string(), chatId: v.string(), sessionId: v.string() },
  returns: v.array(
    v.object({ id: v.id("users"), name: v.string(), color: v.string() }),
  ),
  handler: async (ctx, args) => {
    const userId = normalizeIdOrThrow(ctx.db, "users", args.userId, "User");
    const room = viewersRoom(
      normalizeIdOrThrow(ctx.db, "sessionChats", args.chatId, "Chat"),
    );
    await presence.heartbeat(ctx, room, userId, args.sessionId, HEARTBEAT_MS);
    const members = await presence.listRoom(ctx, room, true, MAX_VIEWERS);
    const users = await Promise.all(
      members.map((member) => {
        const id = ctx.db.normalizeId("users", member.userId);
        return id && id !== userId ? ctx.db.get(id) : null;
      }),
    );
    return users.flatMap((user) =>
      user
        ? [{ id: user._id, name: userDisplayName(user) || "User", color: cursorColor(user) }]
        : [],
    );
  },
});
