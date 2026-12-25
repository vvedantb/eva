import { components } from "./_generated/api";
import { v } from "convex/values";
import { mutation, type QueryCtx } from "./_generated/server";
import { Presence } from "@convex-dev/presence";
import { authQuery, authMutation } from "./functions";
import { cursorData, cursorFields } from "./_presence/cursor";
import { getCurrentUserId } from "./_auth/currentUser";
import {
  getUserPresenceRow,
  shouldWriteLastSeenAt,
  upsertUserPresence,
} from "./_users/lastSeen";

const presence = new Presence(components.presence);

/**
 * The presence user id of one user online in `roomId`, or null when nobody is.
 * Server-side helper for sweeps (no room token needed); never expose it
 * directly to clients.
 */
export async function firstPresentUserInRoom(
  ctx: QueryCtx,
  roomId: string,
): Promise<string | null> {
  const members = await presence.listRoom(ctx, roomId, true, 1);
  return members[0]?.userId ?? null;
}

const LAST_SEEN_ROOM_ID = "platform";

function isAppInternalPath(path: string): boolean {
  if (!path.startsWith("/") || path.startsWith("//")) return false;
  if (path.includes("\\")) return false;
  for (let i = 0; i < path.length; i++) {
    const code = path.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

export const heartbeat = authMutation({
  args: {
    roomId: v.string(),
    userId: v.string(),
    sessionId: v.string(),
    interval: v.number(),
  },
  handler: async (ctx, { roomId, userId, sessionId, interval }) => {
    if (userId !== ctx.userId) {
      throw new Error("Cannot send heartbeat for another user");
    }
    const result = await presence.heartbeat(
      ctx,
      roomId,
      userId,
      sessionId,
      interval,
    );
    if (roomId === LAST_SEEN_ROOM_ID) {
      const row = await getUserPresenceRow(ctx.db, ctx.userId);
      if (shouldWriteLastSeenAt(row?.lastSeenAt, Date.now())) {
        await upsertUserPresence(ctx.db, ctx.userId, {
          lastSeenAt: Date.now(),
        });
      }
    }
    return result;
  },
});

export const updatePath = authMutation({
  args: { path: v.string() },
  returns: v.null(),
  handler: async (ctx, { path }) => {
    if (!isAppInternalPath(path)) throw new Error("Invalid path");
    const row = await getUserPresenceRow(ctx.db, ctx.userId);
    if (row?.lastSeenPath !== path) {
      await upsertUserPresence(ctx.db, ctx.userId, { lastSeenPath: path });
    }
    return null;
  },
});

export const list = authQuery({
  args: { roomToken: v.string() },
  handler: async (ctx, { roomToken }) => {
    return await presence.list(ctx, roomToken);
  },
});

export const disconnect = mutation({
  args: { sessionToken: v.string() },
  returns: v.null(),
  handler: async (ctx, { sessionToken }) => {
    const userId = await getCurrentUserId(ctx);
    if (!userId) return null;
    await presence.disconnect(ctx, sessionToken);
    return null;
  },
});

/** Updates the current user's cursor in a room. */
export const updateCursor = authMutation({
  args: { roomId: v.string(), ...cursorFields },
  handler: async (ctx, { roomId, ...cursor }) => {
    const user = await ctx.db.get(ctx.userId);
    if (!user) return;
    await presence.updateRoomUser(
      ctx,
      roomId,
      ctx.userId,
      cursorData(user, cursor),
    );
  },
});

/**
 * Flags whether the current user is typing in a room, broadcasting their name
 * so teammates can show a "X is typing" indicator. Stored on the ephemeral
 * presence record (not the DB), so it auto-clears when the user goes offline.
 */
export const updateTyping = authMutation({
  args: {
    roomId: v.string(),
    isTyping: v.boolean(),
  },
  handler: async (ctx, { roomId, isTyping }) => {
    const user = await ctx.db.get(ctx.userId);
    if (!user) return;
    await presence.updateRoomUser(ctx, roomId, ctx.userId, {
      isTyping,
      firstName: user.firstName ?? user.fullName ?? "User",
      accentColor: user.customTheme?.accentColor,
    });
  },
});
