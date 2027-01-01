import { compareValues, v } from "convex/values";
import { chatAgents } from "../_sessions/backgroundAgents";
import { internal } from "../_generated/api";
import {
  internalAction,
  internalMutation,
  internalQuery,
} from "../_generated/server";
import {
  findMainChat,
  insertMainChat,
  moveLegacyTranscriptPage,
} from "../_sessionChats/helpers";
import { closeTurn } from "../_chat/turnStore";
import {
  pagedReader,
  READ_PAGE_SIZE,
  readAllPages,
} from "../_shared/readLimits";

const BATCH_TIME_BUDGET_MS = 4 * 60 * 1000;

const MAX_PAGES_PER_SESSION = 10_000;

export const backfillSessionChats = internalAction({
  args: { cursor: v.optional(v.number()) },
  returns: v.object({
    processed: v.number(),
    failed: v.number(),
    done: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const deadline = Date.now() + BATCH_TIME_BUDGET_MS;
    let cursor = args.cursor;
    let processed = 0;
    let failed = 0;

    while (Date.now() < deadline) {
      const next = await ctx.runQuery(
        internal._migrations.backfillSessionChats.nextSession,
        { cursor },
      );
      if (next === null) {
        console.log(
          `backfillSessionChats done: processed=${processed} failed=${failed}`,
        );
        return { processed, failed, done: true };
      }
      try {
        let pages = 0;
        let sessionDone = false;
        while (!sessionDone) {
          if (pages >= MAX_PAGES_PER_SESSION) {
            throw new Error(`gave up after ${MAX_PAGES_PER_SESSION} pages`);
          }
          sessionDone = await ctx.runMutation(
            internal._migrations.backfillSessionChats.backfillSessionStep,
            { sessionId: next.sessionId },
          );
          pages += 1;
        }
      } catch (error) {
        failed += 1;
        console.error(
          `backfillSessionChats: session ${next.sessionId} failed, skipping`,
          error,
        );
      }
      processed += 1;
      cursor = next.creationTime;
    }

    console.log(
      `backfillSessionChats batch: processed=${processed} failed=${failed} cursor=${cursor}`,
    );
    await ctx.scheduler.runAfter(
      0,
      internal._migrations.backfillSessionChats.backfillSessionChats,
      { cursor },
    );
    return { processed, failed, done: false };
  },
});

export const nextSession = internalQuery({
  args: { cursor: v.optional(v.number()) },
  returns: v.union(
    v.null(),
    v.object({ sessionId: v.id("sessions"), creationTime: v.number() }),
  ),
  handler: async (ctx, args) => {
    const cursor = args.cursor;
    const session = await ctx.db
      .query("sessions")
      .withIndex("by_creation_time", (q) =>
        cursor === undefined ? q : q.gt("_creationTime", cursor),
      )
      .first();
    if (!session) return null;
    return { sessionId: session._id, creationTime: session._creationTime };
  },
});

/** Retire an old session copy only if the main chat still holds the entire settled roster. */
export const compactSessionRoster = internalMutation({
  args: { sessionId: v.id("sessions") },
  returns: v.boolean(),
  handler: async ({ db }, { sessionId }) => {
    const session = await db.get(sessionId);
    const copy = session?.backgroundAgents;
    if (!copy || copy.some(agent => agent.status === "running")) return false;
    const main = await findMainChat(db, sessionId);
    if (!main) return false;
    const roster = await chatAgents(db, main);
    if (!roster || compareValues(roster, copy) !== 0) return false;
    await db.patch(sessionId, { backgroundAgents: undefined });
    return true;
  },
});

export const backfillSessionStep = internalMutation({
  args: { sessionId: v.id("sessions") },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session) return true;
    const chat =
      (await findMainChat(ctx.db, session._id)) ??
      (await insertMainChat(ctx, session, {}));
    if (!(await moveLegacyTranscriptPage(ctx, session._id, chat._id))) {
      return false;
    }

    const legacyTurns = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("turns")
        .withIndex("by_entity_open", (q) =>
          q.eq("entityId", session._id).eq("open", true),
        )
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    for (const turn of legacyTurns) {
      await closeTurn(ctx, turn, "error", {
        error: "Closed by the session chats migration",
      });
    }
    return true;
  },
});
