import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalMutation } from "../_generated/server";
import {
  findMainChat,
  moveLegacyTranscriptPage,
} from "../_sessionChats/helpers";

const SESSIONS_PER_BATCH = 5;
const DRAFTS_PER_BATCH = 200;

export const moveLegacyChatRows = internalMutation({
  args: { cursor: v.optional(v.number()) },
  returns: v.object({ processed: v.number(), done: v.boolean() }),
  handler: async (ctx, args) => {
    const cursor = args.cursor;
    const sessions = await ctx.db
      .query("sessions")
      .withIndex("by_creation_time", (q) =>
        cursor === undefined ? q : q.gt("_creationTime", cursor),
      )
      .order("asc")
      .take(SESSIONS_PER_BATCH);

    for (const session of sessions) {
      const chat = await findMainChat(ctx.db, session._id);
      if (!chat) continue;
      const moved = await moveLegacyTranscriptPage(ctx, session._id, chat._id);
      if (!moved) {
        await ctx.scheduler.runAfter(
          0,
          internal._sessionChats.mutations.moveLegacyTranscript,
          { from: session._id, chatId: chat._id },
        );
      }
    }

    const last = sessions[sessions.length - 1];
    const done = sessions.length < SESSIONS_PER_BATCH || last === undefined;
    if (done) {
      await ctx.scheduler.runAfter(
        0,
        internal._migrations.moveLegacyChatRows.moveLegacySessionDrafts,
        {},
      );
    } else {
      await ctx.scheduler.runAfter(
        0,
        internal._migrations.moveLegacyChatRows.moveLegacyChatRows,
        { cursor: last._creationTime },
      );
    }
    return { processed: sessions.length, done };
  },
});

export const moveLegacySessionDrafts = internalMutation({
  args: { cursor: v.optional(v.number()) },
  returns: v.object({ processed: v.number(), done: v.boolean() }),
  handler: async (ctx, args) => {
    const cursor = args.cursor;
    const drafts = await ctx.db
      .query("drafts")
      .withIndex("by_creation_time", (q) =>
        cursor === undefined ? q : q.gt("_creationTime", cursor),
      )
      .order("asc")
      .take(DRAFTS_PER_BATCH);

    for (const draft of drafts) {
      if (draft.kind !== "sessionChat" || draft.chatId !== undefined) continue;
      if (draft.sessionId === undefined) continue;
      const chat = await findMainChat(ctx.db, draft.sessionId);
      if (chat) await ctx.db.patch(draft._id, { chatId: chat._id });
    }

    const last = drafts[drafts.length - 1];
    const done = drafts.length < DRAFTS_PER_BATCH || last === undefined;
    if (!done) {
      await ctx.scheduler.runAfter(
        0,
        internal._migrations.moveLegacyChatRows.moveLegacySessionDrafts,
        { cursor: last._creationTime },
      );
    }
    return { processed: drafts.length, done };
  },
});
