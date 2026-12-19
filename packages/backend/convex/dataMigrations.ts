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
  migrateSessionRow,
  moveTaskIntoSession,
  repointArtifact,
  repointAutomationRun,
  repointBatch,
  repointChatLogEntry,
  repointChatRead,
  repointDoc,
  repointEvaluationReport,
  repointMessage,
  repointNotification,
  repointPreviewToolCall,
  repointProposal,
  repointPullRequest,
  repointReport,
  repointRoutedThread,
  repointRunSummary,
  repointSubscriber,
  repointTaskRun,
  repointWake,
  repointWebhookEvent,
} from "./_migrations/tasksIntoSessions";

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
 * B14, step 1: each `agentTasks` row moves into its session (one with no
 * sandbox is inserted when it has none); a deleted task's session is deleted.
 * Safe to re-run: a moved task has `movedToSessionId`.
 */
export const tasksIntoSessionsTasks = dataMigrations.define({
  table: "agentTasks",
  batchSize: 20,
  migrateOne: async (ctx, task) => {
    await moveTaskIntoSession(ctx, task);
  },
});

/** B14, step 2: coordinator chats get `coordinatorOf`; leftover old-shape work sessions get their record. */
export const tasksIntoSessionsSessions = dataMigrations.define({
  table: "sessions",
  batchSize: 50,
  migrateOne: async (ctx, session) => {
    await migrateSessionRow(ctx, session);
  },
});

/** B14, step 3: task-owned PR rows become session-owned. */
export const tasksIntoSessionsPullRequests = dataMigrations.define({
  table: "pullRequests",
  migrateOne: async (ctx, row) => { await repointPullRequest(ctx, row); },
});

/** B14: subscribers name the session. */
export const tasksIntoSessionsSubscribers = dataMigrations.define({
  table: "taskSubscribers",
  migrateOne: async (ctx, row) => { await repointSubscriber(ctx, row); },
});

/** B14: task runs name the session. */
export const tasksIntoSessionsTaskRuns = dataMigrations.define({
  table: "taskRuns",
  migrateOne: async (ctx, row) => { await repointTaskRun(ctx, row); },
});

/** B14: run summaries name the session. */
export const tasksIntoSessionsRunSummaries = dataMigrations.define({
  table: "agentTaskRunSummaries",
  migrateOne: async (ctx, row) => { await repointRunSummary(ctx, row); },
});

/** B14: project reports and asks name the session. */
export const tasksIntoSessionsReports = dataMigrations.define({
  table: "projectTaskReports",
  migrateOne: async (ctx, row) => { await repointReport(ctx, row); },
});

/** B14: project batches list sessions. */
export const tasksIntoSessionsBatches = dataMigrations.define({
  table: "projectTaskBatches",
  migrateOne: async (ctx, row) => { await repointBatch(ctx, row); },
});

/** B14: coordinator wakes name the session. */
export const tasksIntoSessionsWakes = dataMigrations.define({
  table: "projectCoordinatorWakes",
  migrateOne: async (ctx, row) => { await repointWake(ctx, row); },
});

/** B14: webhook events name the session. */
export const tasksIntoSessionsWebhookEvents = dataMigrations.define({
  table: "githubWebhookEvents",
  migrateOne: async (ctx, row) => { await repointWebhookEvent(ctx, row); },
});

/** B14: coordinator links, sent-to copies, project update senders and thread lists name sessions. */
export const tasksIntoSessionsMessages = dataMigrations.define({
  table: "messages",
  batchSize: 200,
  migrateOne: async (ctx, row) => { await repointMessage(ctx, row); },
});

/** B14: chat sources of docs name the session. */
export const tasksIntoSessionsDocs = dataMigrations.define({
  table: "docs",
  batchSize: 20,
  migrateOne: async (ctx, row) => { await repointDoc(ctx, row); },
});

/** B14: chat sources and parents of artifacts name the session. */
export const tasksIntoSessionsArtifacts = dataMigrations.define({
  table: "artifacts",
  migrateOne: async (ctx, row) => { await repointArtifact(ctx, row); },
});

/** B14: chat sources and parents of chat log entries name the session. */
export const tasksIntoSessionsChatLogEntries = dataMigrations.define({
  table: "chatLogEntries",
  migrateOne: async (ctx, row) => { await repointChatLogEntry(ctx, row); },
});

/** B14: session proposals made in a task chat belong to the session. */
export const tasksIntoSessionsProposals = dataMigrations.define({
  table: "sessionProposals",
  migrateOne: async (ctx, row) => { await repointProposal(ctx, row); },
});

/** B14: preview tool calls made in a task chat belong to the session. */
export const tasksIntoSessionsPreviewToolCalls = dataMigrations.define({
  table: "previewToolCalls",
  migrateOne: async (ctx, row) => { await repointPreviewToolCall(ctx, row); },
});

/** B14: chat reads of a task name the session; a project session's read is no longer nested. */
export const tasksIntoSessionsChatReads = dataMigrations.define({
  table: "chatReads",
  migrateOne: async (ctx, row) => { await repointChatRead(ctx, row, inboxRank); },
});

/** B14: notification chat targets name the session. */
export const tasksIntoSessionsNotifications = dataMigrations.define({
  table: "notifications",
  batchSize: 200,
  migrateOne: async (ctx, row) => { await repointNotification(ctx, row); },
});

/** B14: routed threads started from a task have the session as source. */
export const tasksIntoSessionsRoutedThreads = dataMigrations.define({
  table: "routedThreads",
  migrateOne: async (ctx, row) => { await repointRoutedThread(ctx, row); },
});

/** B14: automation runs name the sessions they created and matched. */
export const tasksIntoSessionsAutomationRuns = dataMigrations.define({
  table: "automationRuns",
  batchSize: 20,
  migrateOne: async (ctx, row) => { await repointAutomationRun(ctx, row); },
});

/** B14: evaluation issues name their fix session. */
export const tasksIntoSessionsEvaluationReports = dataMigrations.define({
  table: "evaluationReports",
  batchSize: 20,
  migrateOne: async (ctx, row) => { await repointEvaluationReport(ctx, row); },
});

/**
 * B14: moves every task into its session, then re-points every task id to
 * the session id, in order. Safe to re-run. Run once after the deploy:
 *
 *   npx convex run dataMigrations:tasksIntoSessions --prod
 */
export const tasksIntoSessions = dataMigrations.runner([
  internal.dataMigrations.tasksIntoSessionsTasks,
  internal.dataMigrations.tasksIntoSessionsSessions,
  internal.dataMigrations.tasksIntoSessionsPullRequests,
  internal.dataMigrations.tasksIntoSessionsSubscribers,
  internal.dataMigrations.tasksIntoSessionsTaskRuns,
  internal.dataMigrations.tasksIntoSessionsRunSummaries,
  internal.dataMigrations.tasksIntoSessionsReports,
  internal.dataMigrations.tasksIntoSessionsBatches,
  internal.dataMigrations.tasksIntoSessionsWakes,
  internal.dataMigrations.tasksIntoSessionsWebhookEvents,
  internal.dataMigrations.tasksIntoSessionsMessages,
  internal.dataMigrations.tasksIntoSessionsDocs,
  internal.dataMigrations.tasksIntoSessionsArtifacts,
  internal.dataMigrations.tasksIntoSessionsChatLogEntries,
  internal.dataMigrations.tasksIntoSessionsProposals,
  internal.dataMigrations.tasksIntoSessionsPreviewToolCalls,
  internal.dataMigrations.tasksIntoSessionsChatReads,
  internal.dataMigrations.tasksIntoSessionsNotifications,
  internal.dataMigrations.tasksIntoSessionsRoutedThreads,
  internal.dataMigrations.tasksIntoSessionsAutomationRuns,
  internal.dataMigrations.tasksIntoSessionsEvaluationReports,
]);
