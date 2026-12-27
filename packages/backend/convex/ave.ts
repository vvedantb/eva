import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import type { DatabaseReader } from "./_generated/server";
import { authMutation, authQuery } from "./functions";
import {
  avePageContextArgValidator,
  messageFields,
} from "./_validators/tableFields";
import { resolvePageEntity } from "./_ave/pageEntity";
import { avePageLines } from "./_ave/pageLines";
import { findLiveThread, getOrCreateLiveThread } from "./_ave/threads";
import {
  aveSandboxRepoId,
  ensureAveChat,
  findAveChat,
} from "./_ave/session";
import { readStreamingActivity } from "./streaming";
import { hasOpenChatTurn } from "./_chat/turnProjection";
import { newestChatRows } from "./_messages/taskEvents";
import { fullActivity, trimActivityLogForTranscript } from "./_messages/activityLog";
import {
  cancelChatExecution,
  sendSessionChatMessage,
  stickyTurnSettings,
} from "./_sessions/execution";
import { normalizeAIModel } from "./validators";
import { archiveSession } from "./_sessions/archive";
import { requestSessionSandboxStop } from "./_sessions/sandbox";

const MAX_MESSAGE_CHARS = 20_000;
const MAX_PAGE_FIELD_CHARS = 500;
const MAX_SELECTION_CHARS = 4_000;
const LIST_LIMIT = 200;

async function liveAveChat(
  db: DatabaseReader,
  thread: Doc<"aveThreads"> | null,
) {
  return thread ? await findAveChat(db, thread) : null;
}

/** Ave is ready once an admin has picked the repo its sandbox runs on. */
export const isConfigured = authQuery({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => (await aveSandboxRepoId(ctx.db)) !== undefined,
});

export const getThread = authQuery({
  args: {},
  returns: v.union(
    v.object({
      _id: v.id("aveThreads"),
      status: v.union(v.literal("idle"), v.literal("running")),
      readAt: v.optional(v.number()),
      sessionId: v.optional(v.id("sessions")),
      chatId: v.optional(v.id("sessionChats")),
    }),
    v.null(),
  ),
  handler: async (ctx) => {
    const thread = await findLiveThread(ctx.db, ctx.userId);
    if (!thread) return null;
    const ave = await liveAveChat(ctx.db, thread);
    const running = ave ? await hasOpenChatTurn(ctx.db, ave.session._id) : false;
    return {
      _id: thread._id,
      status: running ? ("running" as const) : ("idle" as const),
      readAt: thread.readAt,
      sessionId: ave?.session._id,
      chatId: ave?.chat._id,
    };
  },
});

/** The chat is on screen: clears the launcher's unread dot. */
export const markRead = authMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const thread = await findLiveThread(ctx.db, ctx.userId);
    if (!thread) return null;
    await ctx.db.patch(thread._id, { readAt: Date.now() });
    return null;
  },
});

export const listMessages = authQuery({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("messages"),
      _creationTime: v.number(),
      ...messageFields,
    }),
  ),
  handler: async (ctx) => {
    const ave = await liveAveChat(
      ctx.db,
      await findLiveThread(ctx.db, ctx.userId),
    );
    if (!ave) return [];
    const recent = await newestChatRows(ctx.db, ave.chat._id, LIST_LIMIT);
    return Promise.all(recent.reverse().map(async ({ foldedActivity, ...row }) => {
      const log = foldedActivity ? await fullActivity(ctx.db, { ...row, foldedActivity }) : row.activityLog;
      const activityLog = trimActivityLogForTranscript(log);
      return activityLog === row.activityLog ? row : { ...row, activityLog };
    }));
  },
});

export const getStreaming = authQuery({
  args: {},
  returns: v.union(
    v.object({
      currentActivity: v.string(),
      currentContent: v.optional(v.string()),
    }),
    v.null(),
  ),
  handler: async (ctx) => {
    const ave = await liveAveChat(
      ctx.db,
      await findLiveThread(ctx.db, ctx.userId),
    );
    if (!ave) return null;
    const streaming = await readStreamingActivity(ctx, String(ave.chat._id));
    return streaming
      ? {
          currentActivity: streaming.currentActivity,
          currentContent: streaming.currentContent,
        }
      : null;
  },
});

export const send = authMutation({
  args: {
    content: v.string(),
    pageContext: avePageContextArgValidator,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const content = args.content.trim();
    if (content === "") return null;
    if (content.length > MAX_MESSAGE_CHARS) {
      throw new Error("Message is too long for Manager Ave");
    }
    const page = args.pageContext;
    const path = page.path.slice(0, MAX_PAGE_FIELD_CHARS);
    const selection = page.selection?.trim().slice(0, MAX_SELECTION_CHARS);
    const entity = await resolvePageEntity(ctx.db, ctx.userId, path);
    const thread = await getOrCreateLiveThread(ctx, ctx.userId);
    const context = await ensureAveChat(ctx, thread);
    const pageLines = avePageLines({
      path,
      title: page.title.slice(0, MAX_PAGE_FIELD_CHARS),
      timeZone: page.timeZone.slice(0, MAX_PAGE_FIELD_CHARS),
      ...(selection ? { selection } : {}),
      ...(entity ? { entity } : {}),
    });
    await sendSessionChatMessage(ctx, {
      context,
      userId: ctx.userId,
      content: `${pageLines}\n\n${content}`,
      displayContent: content,
      settings: stickyTurnSettings(
        context.chat,
        normalizeAIModel(context.chat.lastModel),
      ),
      personTyped: true,
    });
    return null;
  },
});

export const cancel = authMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const ave = await liveAveChat(
      ctx.db,
      await findLiveThread(ctx.db, ctx.userId),
    );
    if (ave) await cancelChatExecution(ctx, ave, { holdQueue: true });
    return null;
  },
});

/**
 * Starts Ave over: archives the thread and its session, and stops the
 * sandbox. Watches on the old thread stop waking anyone
 * (`notifyOrchestratorOfChild` drops watches on archived threads).
 */
export const reset = authMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const thread = await findLiveThread(ctx.db, ctx.userId);
    if (!thread) return null;
    const ave = await liveAveChat(ctx.db, thread);
    if (ave) {
      await cancelChatExecution(ctx, ave, { holdQueue: true });
      await requestSessionSandboxStop(ctx, ave.session._id);
      await archiveSession(ctx, ave.session);
    }
    await ctx.db.patch(thread._id, {
      archivedAt: Date.now(),
      updatedAt: Date.now(),
    });
    return null;
  },
});
