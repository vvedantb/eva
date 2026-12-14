import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { authMutation, authQuery, requireAppAdmin } from "./functions";
import { requestSessionSandboxStop } from "./_sessions/sandbox";
import {
  READ_PAGE_SIZE,
  pagedReader,
  readAllPages,
} from "./_shared/readLimits";

const DAY_MS = 86_400_000;

function parseHHMM(value: string): number | null {
  if (!/^\d{2}:\d{2}$/.test(value)) return null;
  const hours = Number(value.slice(0, 2));
  const minutes = Number(value.slice(3, 5));
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function getLocalParts(
  timestamp: number,
  timeZone: string,
): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(timestamp));
  const find = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "00";
  const hour = Number(find("hour"));
  const minute = Number(find("minute"));
  return {
    date: `${find("year")}-${find("month")}-${find("day")}`,
    minutes: hour * 60 + minute,
  };
}

const sandboxAutoStopSettingsValidator = v.object({
  enabled: v.boolean(),
  time: v.string(),
  timeZone: v.string(),
});

/**
 * Returns the app-wide daily auto-stop settings for the settings UI. Falls
 * back to sensible defaults when no row exists yet: disabled at 22:00 UTC.
 * The idle sweep's settings live in `sandboxIdlePause.ts`.
 */
export const getSandboxAutoStopSettings = authQuery({
  args: {},
  returns: sandboxAutoStopSettingsValidator,
  handler: async (ctx) => {
    const doc = await ctx.db.query("appSettings").first();
    return {
      enabled: doc?.sandboxAutoStopEnabled ?? false,
      time: doc?.sandboxAutoStopTime ?? "22:00",
      timeZone: doc?.sandboxAutoStopTimeZone ?? "UTC",
    };
  },
});

/**
 * Upserts the app-wide sandbox auto-stop settings (app admins only). `timeZone`
 * is the IANA zone captured from the browser at save time so the entered time is
 * interpreted as the user's local time. Changing the schedule clears the
 * last-run guard so the new time can fire today.
 */
export const setSandboxAutoStopSettings = authMutation({
  args: {
    enabled: v.boolean(),
    time: v.string(),
    timeZone: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireAppAdmin(ctx.db, ctx.userId);
    const existing = await ctx.db.query("appSettings").first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        sandboxAutoStopEnabled: args.enabled,
        sandboxAutoStopTime: args.time,
        sandboxAutoStopTimeZone: args.timeZone,
        sandboxAutoStopLastRunDate: undefined,
      });
    } else {
      await ctx.db.insert("appSettings", {
        sandboxAutoStopEnabled: args.enabled,
        sandboxAutoStopTime: args.time,
        sandboxAutoStopTimeZone: args.timeZone,
      });
    }
    return null;
  },
});

/** Internal: reads the full daily auto-stop config for the cron, or null if unset. */
export const getSettingsInternal = internalQuery({
  args: {},
  returns: v.union(
    v.object({
      enabled: v.boolean(),
      time: v.string(),
      timeZone: v.string(),
      lastRunDate: v.union(v.string(), v.null()),
    }),
    v.null(),
  ),
  handler: async (ctx) => {
    const doc = await ctx.db.query("appSettings").first();
    if (!doc) return null;
    return {
      enabled: doc.sandboxAutoStopEnabled,
      time: doc.sandboxAutoStopTime,
      timeZone: doc.sandboxAutoStopTimeZone,
      lastRunDate: doc.sandboxAutoStopLastRunDate ?? null,
    };
  },
});

/** Internal: records the local date of the occurrence the cron just swept. */
export const recordRun = internalMutation({
  args: { date: v.string() },
  returns: v.null(),
  handler: async (ctx, { date }) => {
    const existing = await ctx.db.query("appSettings").first();
    if (existing) {
      await ctx.db.patch(existing._id, { sandboxAutoStopLastRunDate: date });
    }
    return null;
  },
});

/**
 * Internal: the ids of every session whose sandbox is `active`. Shared by the
 * daily sweep and the idle sweep (`sandboxIdlePause.ts`).
 */
export const listActiveSandboxes = internalQuery({
  args: {},
  returns: v.object({ sessionIds: v.array(v.id("sessions")) }),
  handler: async (ctx) => {
    const sessions = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("sessions")
        .withIndex("by_status", (q) => q.eq("status", "active"))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    return {
      sessionIds: sessions.filter((s) => s.sandboxId).map((s) => s._id),
    };
  },
});

/**
 * Internal: stops one session sandbox, the same path as the Stop button minus
 * the auth check. Re-validates `active` first, so a sandbox a user restarted
 * between the scan and this call is left alone.
 */
export const stopSession = internalMutation({
  args: { sessionId: v.id("sessions") },
  returns: v.null(),
  handler: async (ctx, { sessionId }) => {
    const session = await ctx.db.get(sessionId);
    if (!session || session.status !== "active") return null;
    await requestSessionSandboxStop(ctx, sessionId);
    return null;
  },
});

/**
 * Cron entry point. Runs every 15 minutes and stops every active sandbox once
 * per day, at (or just after) the configured local time.
 *
 * It resolves the most recent scheduled occurrence rather than matching an
 * exact tick: if the current local time is past the target, the occurrence is
 * today; otherwise it is yesterday's target. Firing only when the occurrence's
 * date differs from the recorded last-run date makes the sweep idempotent
 * per day, recovers a missed tick (e.g. a deploy gap), and correctly handles
 * targets in the final minutes before midnight.
 */
export const run = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const settings = await ctx.runQuery(
      internal.sandboxAutoStop.getSettingsInternal,
      {},
    );
    if (!settings || !settings.enabled) return null;

    const target = parseHHMM(settings.time);
    if (target === null) return null;

    const now = Date.now();
    const today = getLocalParts(now, settings.timeZone);
    const occurrenceDate =
      today.minutes >= target
        ? today.date
        : getLocalParts(now - DAY_MS, settings.timeZone).date;

    if (settings.lastRunDate === occurrenceDate) return null;

    await ctx.runMutation(internal.sandboxAutoStop.recordRun, {
      date: occurrenceDate,
    });

    const active = await ctx.runQuery(
      internal.sandboxAutoStop.listActiveSandboxes,
      {},
    );
    for (const sessionId of active.sessionIds) {
      await ctx.runMutation(internal.sandboxAutoStop.stopSession, {
        sessionId,
      });
    }
    return null;
  },
});
