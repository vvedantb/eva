import { inboxRank } from "./chatReads";
import { Migrations } from "@convex-dev/migrations";
import { components, internal } from "./_generated/api";
import type { DataModel, Id } from "./_generated/dataModel";
import schema from "./schema";
import { deriveLogUsage } from "./_logs/usage";
import { projectIdForLog } from "./_logs/resolveProjectId";
import { pruneSettledBackgroundAgents } from "./_sessions/backgroundAgents";
import type { BackgroundAgentEntry } from "./_validators/tableFields";
import { MAX_THREAD_REPLIES } from "./_messages/replies";
import { joinThread } from "./_messages/threadParticipants";
import { teamMentionRecipients } from "./_mentions/mentionRecipients";
import { handProjectTriageToEva } from "./_migrations/handTriageToEva";
import { chatPosterId, withChatPoster } from "@eva/shared";
import { simpleViewFlagsPatch } from "@eva/shared/simpleView";
import {
  clearAutomationRunTaskIds,
  clearFeedbackTaskId,
  clearMessageTaskIds,
  clearQueuedMessageTaskIds,
  clearSourceTaskId,
  clearSubscriberTaskId,
  clearWebhookEventTaskId,
  dropTaskCounter,
  ownerToMarker,
} from "./_migrations/clearTaskIdFields";

export const dataMigrations = new Migrations<DataModel, typeof schema>(
  components.migrations,
  {
    migrationsLocationPrefix: "dataMigrations:",
    schema,
  },
);

/** Generic runner: `npx convex run dataMigrations:run '{fn:"dataMigrations:…"}'`. */
export const run = dataMigrations.runner();

export const rankInboxReads = dataMigrations.define({
  table: "chatReads",
  migrateOne: async ({ db }, row) => {
    if (row.inboxNested || row.inboxRank !== undefined) return;
    const parent = await db.get(row.parentId);
    await db.patch(row._id, { inboxRank: parent ? inboxRank(parent) : 0 });
  },
});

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
  migrateOne: async (_ctx, entry) => {
    if (entry.costUsd !== undefined || !entry.rawResultEvent) return;
    const usage = deriveLogUsage(entry.rawResultEvent);
    if (usage.costUsd === undefined) return;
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
    if (projectId !== undefined) return { projectId };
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

/**
 * B14 PR 2: a project preview's or Manager Ave's `sessions.owner` becomes
 * `previewOf` / `aveThreadOf`. Safe to re-run. Run once right after the
 * deploy (until then the 4 preview sessions read as plain sessions):
 *
 *   npx convex run dataMigrations:run '{fn: "dataMigrations:sessionOwnerMarkers"}' --prod
 */
export const sessionOwnerMarkers = dataMigrations.define({
  table: "sessions",
  batchSize: 100,
  migrateOne: async (ctx, row) => { await ownerToMarker(ctx, row); },
});

/** B14 PR 2: subscribers lose their task id; one whose task was deleted goes. */
export const clearTaskIdSubscribers = dataMigrations.define({
  table: "taskSubscribers",
  migrateOne: async (ctx, row) => { await clearSubscriberTaskId(ctx, row); },
});

/** B14 PR 2: webhook events lose their task id. */
export const clearTaskIdWebhookEvents = dataMigrations.define({
  table: "githubWebhookEvents",
  migrateOne: async (ctx, row) => { await clearWebhookEventTaskId(ctx, row); },
});

/** B14 PR 2: messages lose their task ids. */
export const clearTaskIdMessages = dataMigrations.define({
  table: "messages",
  batchSize: 200,
  migrateOne: async (ctx, row) => { await clearMessageTaskIds(ctx, row); },
});

/** B14 PR 2: queued messages lose their task ids. */
export const clearTaskIdQueuedMessages = dataMigrations.define({
  table: "queuedMessages",
  migrateOne: async (ctx, row) => { await clearQueuedMessageTaskIds(ctx, row); },
});

/** B14 PR 2: docs lose a task chat source. */
export const clearTaskIdDocs = dataMigrations.define({
  table: "docs",
  batchSize: 20,
  migrateOne: async (ctx, row) => { await clearSourceTaskId(ctx, row); },
});

/** B14 PR 2: artifacts lose a task chat source. */
export const clearTaskIdArtifacts = dataMigrations.define({
  table: "artifacts",
  migrateOne: async (ctx, row) => { await clearSourceTaskId(ctx, row); },
});

/** B14 PR 2: chat log entries lose a task chat source. */
export const clearTaskIdChatLogEntries = dataMigrations.define({
  table: "chatLogEntries",
  migrateOne: async (ctx, row) => { await clearSourceTaskId(ctx, row); },
});

/** B14 PR 2: feedback left in a task chat takes its source from that chat. */
export const clearTaskIdFeedback = dataMigrations.define({
  table: "feedback",
  migrateOne: async (ctx, row) => { await clearFeedbackTaskId(ctx, row); },
});

/** B14 PR 2: automation runs lose their task ids. */
export const clearTaskIdAutomationRuns = dataMigrations.define({
  table: "automationRuns",
  batchSize: 20,
  migrateOne: async (ctx, row) => { await clearAutomationRunTaskIds(ctx, row); },
});

/** B14 PR 2: the task number counters go. */
export const clearTaskIdCounters = dataMigrations.define({
  table: "repoEntityCounters",
  migrateOne: async (ctx, row) => { await dropTaskCounter(ctx, row); },
});

/**
 * B14 PR 2: every task id left after `tasksIntoSessions` (ids of deleted
 * tasks, and tables it did not walk) goes, so a follow-up can drop the
 * fields. Safe to re-run. Run once after the deploy:
 *
 *   npx convex run dataMigrations:clearTaskIdFields --prod
 */
export const clearTaskIdFields = dataMigrations.runner([
  internal.dataMigrations.clearTaskIdSubscribers,
  internal.dataMigrations.clearTaskIdWebhookEvents,
  internal.dataMigrations.clearTaskIdMessages,
  internal.dataMigrations.clearTaskIdQueuedMessages,
  internal.dataMigrations.clearTaskIdDocs,
  internal.dataMigrations.clearTaskIdArtifacts,
  internal.dataMigrations.clearTaskIdChatLogEntries,
  internal.dataMigrations.clearTaskIdFeedback,
  internal.dataMigrations.clearTaskIdAutomationRuns,
  internal.dataMigrations.clearTaskIdCounters,
]);
