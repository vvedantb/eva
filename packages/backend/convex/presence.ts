import { components } from "./_generated/api";
import { v } from "convex/values";
import { DEFAULT_ACCENT_COLOR } from "./validators";
import { mutation, type QueryCtx } from "./_generated/server";
import { Presence } from "@convex-dev/presence";
import { authQuery, authMutation } from "./functions";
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

/** Sends a presence heartbeat for the current user in a room, updating lastSeenAt periodically. */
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

/** Updates the current page path for the user, shown to teammates in the sidebar. */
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

/** Lists all currently present users in a room. */
export const list = authQuery({
  args: { roomToken: v.string() },
  handler: async (ctx, { roomToken }) => {
    return await presence.list(ctx, roomToken);
  },
});

/** Disconnects a user's session from a room. */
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

/**
 * Updates the current user's cursor in a room. `x`/`y` are viewport percent
 * (fallback); `anchor` is the DOM path under the cursor with `ax`/`ay` inside
 * it, `hover` the interactive element under it, `scrollPath`/`scrollRatio` the
 * last scrolled container, and `click` marks a click for the ripple.
 */
export const updateCursor = authMutation({
  args: {
    roomId: v.string(),
    x: v.number(),
    y: v.number(),
    anchor: v.optional(v.string()),
    ax: v.optional(v.number()),
    ay: v.optional(v.number()),
    hover: v.optional(v.string()),
    scrollPath: v.optional(v.string()),
    scrollRatio: v.optional(v.number()),
    click: v.optional(v.boolean()),
  },
  handler: async (ctx, { roomId, ...cursor }) => {
    const user = await ctx.db.get(ctx.userId);
    if (!user) return;
    await presence.updateRoomUser(ctx, roomId, ctx.userId, {
      ...cursor,
      firstName: user.firstName ?? user.fullName ?? "User",
      accentColor: user.customTheme?.accentColor ?? DEFAULT_ACCENT_COLOR,
      updatedAt: Date.now(),
    });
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
    });
  },
});
