import { inboxRank } from "./chatReads";
import { Migrations } from "@convex-dev/migrations";
import { components, internal } from "./_generated/api";
import type { DataModel, Id } from "./_generated/dataModel";
import schema from "./schema";
import { deriveLogUsage } from "./_logs/usage";
import { pruneSettledBackgroundAgents } from "./_sessions/backgroundAgents";
import type { BackgroundAgentEntry } from "./_validators/tableFields";
import { MAX_THREAD_REPLIES } from "./_messages/replies";
import { joinThread } from "./_messages/threadParticipants";
import { teamMentionRecipients } from "./_mentions/mentionRecipients";
import { handProjectTriageToEva } from "./_migrations/handTriageToEva";
import { reconcileTaskCloseTimes } from "./_agentTasks/closeTimes";
import { chatPosterId, isLivePrState, withChatPoster } from "@eva/shared";
import { simpleViewFlagsPatch } from "@eva/shared/simpleView";
import {
  branchMerged,
  settleTaskPrs,
  taskRunPending,
} from "./_agentTasks/settle";
import { findOwnedSession, sessionOwnerEntityId } from "./_sessions/owner";
import { taskLeavesProject } from "./_sessions/leaveProject";
import { recordTaskRun } from "./_agentTasks/taskRuns";
import {
  listOwnerPullRequests,
  schedulePullRequestAction,
  syncOwnerPrSummary,
} from "./_pullRequests/store";

/**
 * Convex Migrations component — batched online migrations with progress,
 * resume, dry-run, and cancel. Prefer this over hand-rolled paginated
 * internalMutations for table-wide backfills.
 *
 * Hand-rolled one-offs still live under `_migrations/` and are re-exported
 * from `migrations.ts`. New table sweeps should `define` here instead.
 *
 * Docs: https://www.convex.dev/components/migrations
 *
 * Examples:
 *   export const setDefault = dataMigrations.define({
 *     table: "users",
 *     migrateOne: async (ctx, doc) => {
 *       if (doc.someField === undefined) {
 *         return { someField: "default" };
 *       }
 *     },
 *   });
 *
 *   npx convex run dataMigrations:setDefault '{dryRun: true}'
 *   npx convex run dataMigrations:setDefault
 *   npx convex run dataMigrations:run '{fn: "dataMigrations:setDefault"}'
 *   npx convex run --component migrations lib:getStatus --watch
 *   npx convex run --component migrations lib:cancel '{name: "dataMigrations:setDefault"}'
 */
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

export const indexNestedChatReads = dataMigrations.define({
  table: "chatReads",
  migrateOne: async ({ db }, row) => {
    const id = db.normalizeId("sessions", row.parentId);
    const session = id ? await db.get(id) : null;
    if (db.normalizeId("sessionChats", row.parentId) || (session && sessionOwnerEntityId(session))) {
      await db.patch(row._id, { inboxNested: true });
    }
  },
});

/** Moves large SKILL.md bodies out of rows read by repoSkills.listByRepo. */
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

/** Backfills denormalised usage columns on logs rows written before they existed. */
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

/** `npx convex run --prod dataMigrations:pruneBackgroundAgents` */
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
 * Clears the duplicate PRs Eva opened on a task branch after that branch's
 * PR merged (the turn that merged it pushed once more). A live duplicate
 * kept its done task "In review": it closes. A duplicate that is the task's
 * main PR (closed by hand) hands that role back to the newest merged PR, so
 * the task links to its merged work. Then the task settles. Skips a task
 * with a turn open or queued: run it again later.
 *
 *   npx convex run dataMigrations:closeSpentBranchPrs '{dryRun: true}' --prod
 *   npx convex run dataMigrations:closeSpentBranchPrs --prod
 */
export const closeSpentBranchPrs = dataMigrations.define({
  table: "pullRequests",
  migrateOne: async (ctx, pr) => {
    if (pr.owner.kind !== "task" || pr.headBranch === undefined) return;
    const live = isLivePrState(pr.state);
    if (!live && !(pr.primary && pr.state === "closed")) return;
    const taskId = pr.owner.taskId;
    if (!(await branchMerged(ctx.db, taskId, pr.headBranch))) return;
    if (await taskRunPending(ctx, taskId)) return;
    const now = Date.now();
    if (live) await schedulePullRequestAction(ctx, pr, { kind: "close" });
    await ctx.db.patch(pr._id, {
      state: "closed",
      primary: false,
      watch: undefined,
      updatedAt: now,
    });
    if (pr.primary) {
      const [merged] = await listOwnerPullRequests(ctx.db, pr.owner).then(
        (rows) => rows.filter((row) => row.state === "merged"),
      );
      if (merged) await ctx.db.patch(merged._id, { primary: true, updatedAt: now });
    }
    await syncOwnerPrSummary(ctx, { kind: "task", taskId });
    await settleTaskPrs(ctx, taskId);
  },
});

/**
 * Settles tasks whose PR merged while a turn was open, and whose turn then
 * closed without a settle (a synthetic continuation, Stop or a stall). They
 * sat in Review or In Progress; they move to Done. Skips a task with a turn
 * open or queued. Safe to re-run.
 *
 *   npx convex run dataMigrations:settleMergedTasks '{dryRun: true}' --prod
 *   npx convex run dataMigrations:settleMergedTasks --prod
 */
export const settleMergedTasks = dataMigrations.define({
  table: "pullRequests",
  migrateOne: async (ctx, pr) => {
    if (pr.owner.kind !== "task" || pr.state !== "merged") return;
    await settleTaskPrs(ctx, pr.owner.taskId);
  },
});

/**
 * B7: a session's task record that the session's archive hid comes back as a
 * Done or Cancelled card. For a task, `archivedAt` now means deleted; for a
 * session, archived means finished. A record whose session is live or deleted
 * stays as it is. Safe to re-run.
 *
 *   npx convex run dataMigrations:run '{fn: "dataMigrations:unhideSessionRecords"}' --prod
 */
export const unhideSessionRecords = dataMigrations.define({
  table: "agentTasks",
  migrateOne: async (ctx, task) => {
    if (task.origin !== "session" || task.archivedAt === undefined) return;
    const session = await findOwnedSession(ctx.db, {
      kind: "task",
      taskId: task._id,
    });
    if (!session || session.archive === undefined) return;
    await ctx.db.patch(task._id, { archivedAt: undefined });
    await reconcileTaskCloseTimes(ctx, task._id);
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

/**
 * Writes a `taskRuns` row for every closed task-mode turn of a task's live
 * session, as `closeTurn` now does for each new one. Turns carry prompts, so
 * the batch is small. A turn that already has its row is skipped, so a
 * second run changes nothing.
 *
 *   npx convex run dataMigrations:run '{fn: "dataMigrations:backfillTaskRuns"}' --prod
 */
export const backfillTaskRuns = dataMigrations.define({
  table: "turns",
  batchSize: 20,
  migrateOne: async (ctx, turn) => {
    if (turn.open || turn.taskRun === undefined) return;
    if (turn.sessionId === undefined) return;
    const session = await ctx.db.get(turn.sessionId);
    if (session?.owner.kind !== "task" || session.deletedAt !== undefined) {
      return;
    }
    const task = await ctx.db.get(session.owner.taskId);
    if (!task) return;
    await recordTaskRun(
      ctx,
      task,
      turn,
      turn.finishedAt ?? turn.turnStartedAt,
      turn.state === "done",
    );
  },
});

/**
 * Converts the draft quick tasks that `quickTasksToSessions` skipped but that
 * already had a task-owned session (10 in prod on 15 December 2026): the
 * session becomes standalone and the task gets `origin: "session"`
 * (`taskLeavesProject`). A deleted draft (`archivedAt`) and a draft with no
 * session are left as is. Safe to re-run. Run once after the deploy:
 *
 *   npx convex run dataMigrations:draftQuickTasksToSessions --prod
 */
export const draftQuickTasksToSessions = dataMigrations.define({
  table: "agentTasks",
  migrateOne: async (ctx, task) => {
    if (task.projectId !== undefined || task.origin === "session") return;
    if (task.status !== "draft" || task.archivedAt !== undefined) return;
    await taskLeavesProject(ctx, task._id);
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
