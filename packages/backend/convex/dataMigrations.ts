import { Migrations } from "@convex-dev/migrations";
import { components, internal } from "./_generated/api";
import type { DataModel, Id } from "./_generated/dataModel";
import schema from "./schema";
import { deriveLogUsage } from "./_logs/usage";
import { projectIdForLog } from "./_logs/resolveProjectId";
import { invalidateProjectMeter } from "./_logs/projectMeter";
import { pruneSettledBackgroundAgents } from "./_sessions/backgroundAgents";
import type { BackgroundAgentEntry } from "./_validators/tableFields";
import { bumpThreadRoot, MAX_THREAD_REPLIES } from "./_messages/replies";
import { joinThread } from "./_messages/threadParticipants";
import { teamMentionRecipients } from "./_mentions/mentionRecipients";
import { handProjectTriageToEva } from "./_migrations/handTriageToEva";
import { chatPosterId, withChatPoster } from "@eva/shared";
import { simpleViewFlagsPatch } from "@eva/shared/simpleView";
import { isTaskEvent } from "./_messages/taskEvents";

export const dataMigrations = new Migrations<DataModel, typeof schema>(
  components.migrations,
  {
    migrationsLocationPrefix: "dataMigrations:",
    schema,
  },
);

/** Generic runner: `npx convex run dataMigrations:run '{fn:"dataMigrations:…"}'`. */
export const run = dataMigrations.runner();

export const splitRepoSkillContent = dataMigrations.define({
  table: "repoSkills",
  migrateOne: async (ctx, skill) => {
    if (!skill.content) return;
    const existing = await ctx.db
      .query("repoSkillContents")
      .withIndex("by_skill", (q) => q.eq("skillId", skill._id))
      .unique();
    if (existing) {
      if (existing.content !== skill.content) {
        await ctx.db.patch(existing._id, { content: skill.content });
      }
    } else {
      await ctx.db.insert("repoSkillContents", {
        skillId: skill._id,
        content: skill.content,
      });
    }
    await ctx.db.patch(skill._id, { content: undefined });
  },
});

export const backfillLogUsageFields = dataMigrations.define({
  table: "logs",
  migrateOne: async (ctx, entry) => {
    if (entry.costUsd !== undefined || !entry.rawResultEvent) return;
    const usage = deriveLogUsage(entry.rawResultEvent);
    if (usage.costUsd === undefined) return;
    if (entry.projectId) await invalidateProjectMeter(ctx, entry.projectId);
    return usage;
  },
});

/**
 * Moves each log's raw result JSON into `logResultEvents` so `logs.list` and
 * `usage.summary` stay under the 16 MB read limit. Fills missing usage
 * columns first, since the Runs and Usage tabs read only the columns.
 */
export const splitLogResultEvents = dataMigrations.define({
  table: "logs",
  batchSize: 50,
  migrateOne: async (ctx, entry) => {
    const raw = entry.rawResultEvent;
    if (raw === undefined) return;
    if (entry.projectId) await invalidateProjectMeter(ctx, entry.projectId);
    const existing = await ctx.db
      .query("logResultEvents")
      .withIndex("by_log", (q) => q.eq("logId", entry._id))
      .unique();
    if (!existing) {
      await ctx.db.insert("logResultEvents", { logId: entry._id, rawResultEvent: raw });
    }
    return {
      ...(entry.costUsd === undefined ? deriveLogUsage(raw) : {}),
      rawResultEvent: undefined,
    };
  },
});

/** Tags quick-task and chat runs with their project, so the Stats Runs tab can page each project by index. */
export const tagTaskLogProjects = dataMigrations.define({
  table: "logs",
  migrateOne: async (ctx, entry) => {
    if (entry.projectId !== undefined) return;
    const projectId = await projectIdForLog(ctx.db, entry);
    if (projectId === undefined) return;
    await invalidateProjectMeter(ctx, projectId);
    return { projectId };
  },
});

function pruneBackgroundAgentsPatch(doc: {
  backgroundAgents?: BackgroundAgentEntry[];
}): { backgroundAgents: BackgroundAgentEntry[] } | undefined {
  if (!doc.backgroundAgents) return;
  const pruned = pruneSettledBackgroundAgents(doc.backgroundAgents);
  if (pruned === doc.backgroundAgents) return;
  return { backgroundAgents: pruned };
}

const PRUNE_BACKGROUND_AGENTS_BATCH = 10;

export const pruneSessionChatBackgroundAgents = dataMigrations.define({
  table: "sessionChats",
  batchSize: PRUNE_BACKGROUND_AGENTS_BATCH,
  migrateOne: (_ctx, doc) => pruneBackgroundAgentsPatch(doc),
});

export const pruneSessionBackgroundAgents = dataMigrations.define({
  table: "sessions",
  batchSize: PRUNE_BACKGROUND_AGENTS_BATCH,
  migrateOne: (_ctx, doc) => pruneBackgroundAgentsPatch(doc),
});

export const pruneBackgroundAgents = dataMigrations.runner([
  internal.dataMigrations.pruneSessionChatBackgroundAgents,
  internal.dataMigrations.pruneSessionBackgroundAgents,
]);

const THREAD_PARTICIPANTS_BATCH = 5;

/**
 * Reply threads from before `threadParticipants` (notifications v2.5, part
 * A): each thread's root author, repliers and the people either mentions
 * become following participants, read up to now so no old thread shows
 * "N new". Idempotent: an existing row keeps its follow choice.
 *
 * `npx convex run --prod dataMigrations:backfillThreadParticipants`
 */
export const backfillThreadParticipants = dataMigrations.define({
  table: "sessionChats",
  batchSize: THREAD_PARTICIPANTS_BATCH,
  migrateOne: async (ctx, chat) => {
    const roots = await ctx.db
      .query("messages")
      .withIndex("by_parent_and_last_reply_at", (q) =>
        q.eq("parentId", chat._id).gt("lastReplyAt", 0),
      )
      .take(MAX_THREAD_REPLIES);
    const now = Date.now();
    for (const root of roots) {
      const replies = await ctx.db
        .query("messages")
        .withIndex("by_reply_to", (q) => q.eq("replyTo", root._id))
        .take(MAX_THREAD_REPLIES);
      const people = new Set<Id<"users">>();
      for (const message of [root, ...replies]) {
        if (message.role === "user" && message.userId !== undefined) {
          people.add(message.userId);
        }
        for (const userId of await teamMentionRecipients(
          ctx,
          message.content,
          chat.repoId,
          new Set(),
        )) {
          people.add(userId);
        }
      }
      for (const userId of people) {
        await joinThread(ctx, root._id, userId, now);
      }
    }
  },
});

/**
 * Projects have no Triage any more: every project task still waiting there
 * goes to the project's coordinator (Eva), which groups or starts it. One
 * wake per project; safe to re-run. Run once after the deploy:
 *
 *   npx convex run dataMigrations:handTriageToEva --prod
 */
export const handTriageToEva = dataMigrations.define({
  table: "projects",
  migrateOne: async (ctx, project) => {
    await handProjectTriageToEva(ctx, project);
  },
});

/**
 * Drops `watch.passed` from PR watches: passing checks no longer wake the
 * agent. Safe to re-run. Run once after the deploy, then remove the field:
 *
 *   npx convex run dataMigrations:dropPrWatchPassed --prod
 */
export const dropPrWatchPassed = dataMigrations.define({
  table: "pullRequests",
  migrateOne: async (_ctx, pr) => {
    if (pr.watch?.passed === undefined) return;
    const { passed: _passed, ...watch } = pr.watch;
    return { watch };
  },
});

/**
 * Moves the retired `simpleView` flag to its eight parts: `true` turns every
 * part on, then the old key goes. A user with no `simpleView` key is skipped,
 * so a second run changes nothing.
 *
 *   npx convex run dataMigrations:run '{fn: "dataMigrations:splitSimpleViewFlag"}'
 */
export const splitSimpleViewFlag = dataMigrations.define({
  table: "users",
  migrateOne: async (_ctx, user) => {
    const flags = user.experimentalFlags;
    if (flags?.simpleView === undefined) return;
    const { simpleView, ...rest } = flags;
    return {
      experimentalFlags: simpleView
        ? { ...rest, ...simpleViewFlagsPatch(true) }
        : rest,
    };
  },
});

/**
 * Clears the retired `disableAutoArchive` flag: sessions no longer archive on
 * their own, so the flag does nothing. A user without the key is skipped.
 *
 *   npx convex run dataMigrations:run '{fn: "dataMigrations:dropDisableAutoArchive"}' --prod
 */
export const dropDisableAutoArchive = dataMigrations.define({
  table: "users",
  migrateOne: async (_ctx, user) => {
    const flags = user.experimentalFlags;
    if (flags?.disableAutoArchive === undefined) return;
    const { disableAutoArchive: _removed, ...rest } = flags;
    return { experimentalFlags: rest };
  },
});

const CHAT_POSTERS_BATCH = 5;

/**
 * Fills `sessionChats.posterIds` (the first two people who posted in the
 * main chat, `chatPosterId`) from the stored rows, for chats that predate
 * the field. Until it runs, an old project chat counts as one person, so
 * every message there wakes Eva. Stops a chat's scan at two people. Safe
 * to re-run. Run once after the deploy:
 *
 *   npx convex run dataMigrations:backfillChatPosters --prod
 */
export const backfillChatPosters = dataMigrations.define({
  table: "sessionChats",
  batchSize: CHAT_POSTERS_BATCH,
  migrateOne: async (ctx, chat) => {
    if (chat.posterIds !== undefined) return;
    let posterIds: Id<"users">[] = [];
    for await (const row of ctx.db
      .query("messages")
      .withIndex("by_parent_and_role", (q) =>
        q.eq("parentId", chat._id).eq("role", "user"),
      )) {
      if (row.replyTo !== undefined) continue;
      const posterId = chatPosterId(row);
      if (posterId !== undefined) posterIds = withChatPoster(posterIds, posterId);
      if (posterIds.length === 2) break;
    }
    return { posterIds };
  },
});

const COMMENT_ANSWERS_BATCH = 5;
const COMMENT_ANSWER_SCAN_LIMIT = 6;

/**
 * Fills `messages.answerId` for preview comments from before the field, with
 * the rule the drawer used then: the first top-level assistant row after the
 * comment, unless a person's message comes first. Reads only each chat's
 * comments (`by_parent_and_annotation_page`). Safe to re-run:
 *
 *   npx convex run dataMigrations:backfillCommentAnswers --prod
 */
export const backfillCommentAnswers = dataMigrations.define({
  table: "sessionChats",
  batchSize: COMMENT_ANSWERS_BATCH,
  migrateOne: async (ctx, chat) => {
    for await (const comment of ctx.db
      .query("messages")
      .withIndex("by_parent_and_annotation_page", (q) =>
        q.eq("parentId", chat._id).gte("annotation.pagePath", ""),
      )) {
      if (
        comment.role !== "user" ||
        comment.replyTo !== undefined ||
        comment.answerId !== undefined ||
        comment.quiet === true
      ) {
        continue;
      }
      const after = await ctx.db
        .query("messages")
        .withIndex("by_parent_and_reply_to", (q) =>
          q
            .eq("parentId", chat._id)
            .eq("replyTo", undefined)
            .gt("_creationTime", comment._creationTime),
        )
        .take(COMMENT_ANSWER_SCAN_LIMIT);
      const next = after.find(
        (row) =>
          row.isSystemAlert !== true &&
          !isTaskEvent(row) &&
          (row.role === "user" || row.role === "assistant"),
      );
      if (next?.role === "assistant") {
        await ctx.db.patch(comment._id, { answerId: next._id });
      }
    }
  },
});

const COMMENT_FOLLOW_UPS_BATCH = 20;

/**
 * Moves the coordinator's old follow-ups on preview comments out of the main
 * chat and into each comment's thread, as `splitCoordinatorTurnReply` does
 * now. The parts of one turn share a `timestamp`, so a row with the timestamp
 * of the comment's own answer is the direct reply and stays in the chat.
 * Notifies nobody. Safe to re-run:
 *
 *   npx convex run dataMigrations:moveCommentFollowUpsToThreads --prod
 */
export const moveCommentFollowUpsToThreads = dataMigrations.define({
  table: "messages",
  batchSize: COMMENT_FOLLOW_UPS_BATCH,
  customRange: (q) =>
    q.withIndex("by_reply_quote", (range) =>
      range.gt("replyQuote.messageId", undefined),
    ),
  migrateOne: async (ctx, row) => {
    if (
      row.role !== "assistant" ||
      row.replyTo !== undefined ||
      row.replyQuote === undefined
    ) {
      return;
    }
    const comment = await ctx.db.get(row.replyQuote.messageId);
    if (
      comment?.annotation === undefined ||
      comment.replyTo !== undefined ||
      comment.parentId !== row.parentId
    ) {
      return;
    }
    const answer =
      comment.answerId === undefined ? null : await ctx.db.get(comment.answerId);
    if (answer?.timestamp === row.timestamp) return;
    await ctx.db.patch(row._id, { replyTo: comment._id });
    await bumpThreadRoot(
      ctx,
      comment._id,
      undefined,
      row.finishedAt ?? row.timestamp,
    );
  },
});

/**
 * Puts sessions that were Done before Done work always showed on the Board
 * onto it. Safe to re-run. Run once after the deploy:
 *
 *   npx convex run dataMigrations:showDoneSessionsOnBoard --prod
 */
export const showDoneSessionsOnBoard = dataMigrations.define({
  table: "sessions",
  migrateOne: (_ctx, session) =>
    session.workStatus === "done" && session.personal ? { personal: undefined } : undefined,
});

export const dropSessionOwnFolder = dataMigrations.define({
  table: "sessions",
  customRange: (q) =>
    q.withIndex("by_computer_and_status", (range) => range.gt("computerId", undefined)),
  migrateOne: (_ctx, { ownFolder }) => (ownFolder === undefined ? undefined : { ownFolder: undefined }),
});

export const dropComputerFolders = dataMigrations.define({
  table: "computers",
  migrateOne: (_ctx, { folders }) => (folders === undefined ? undefined : { folders: undefined }),
});

export const dropRepoComputerCommands = dataMigrations.define({
  table: "githubRepos",
  migrateOne: (_ctx, { computerCommands }) =>
    computerCommands === undefined ? undefined : { computerCommands: undefined },
});

/**
 * Chats can no longer work in a person's own folder, and computers run the same
 * commands as the cloud. A cron runs this, so that it happens by itself on every
 * Eva. Then remove the three fields, this and the cron.
 */
export const dropUnusedComputerFields = dataMigrations.runner([
  internal.dataMigrations.dropSessionOwnFolder,
  internal.dataMigrations.dropComputerFolders,
  internal.dataMigrations.dropRepoComputerCommands,
]);
