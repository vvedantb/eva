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
import { backfilledCloseTimes, reconcileTaskCloseTimes } from "./_agentTasks/closeTimes";
import { isLivePrState } from "@eva/shared";
import { simpleViewFlagsPatch } from "@eva/shared/simpleView";
import {
  branchMerged,
  settleTaskPrs,
  taskRunPending,
} from "./_agentTasks/settle";
import { findOwnedSession } from "./_sessions/owner";
import { quickTaskToSession } from "./_sessions/quickTaskToSession";
import { recordTaskRun } from "./_agentTasks/taskRuns";
import {
  drainMovedTaskComment,
  dropCommentDraft,
  dropStaleCommentNotification,
  moveTaskComments,
  retargetCommentNotification,
} from "./_migrations/commentsToReplies";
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
 * Stamps `shippedAt` / `closedAt` on project tasks closed before the progress
 * chart existed (`backfilledCloseTimes`). Open or already stamped tasks are
 * left alone, so it is safe to re-run. Run once after the deploy:
 *
 *   npx convex run dataMigrations:backfillTaskCloseTimes --prod
 */
export const backfillTaskCloseTimes = dataMigrations.define({
  table: "agentTasks",
  migrateOne: async (ctx, task) => {
    if (task.projectId === undefined) return;
    return (await backfilledCloseTimes(ctx, task)) ?? undefined;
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
    if (await taskRunPending(ctx.db, taskId)) return;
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
 * Task comments become replies in the task's chat (B10). Each live comment
 * with an author moves under the task's prompt, oldest first, a whole task
 * at a time (`moveTaskComments`); authorless notes and deleted comments are
 * removed. A moved comment keeps `movedToMessageId`, so it is safe to re-run.
 * The rows are read again first, as an earlier row of the batch may have
 * moved or removed this one.
 */
export const commentsToReplies = dataMigrations.define({
  table: "taskComments",
  batchSize: 10,
  migrateOne: async (ctx, row) => {
    const comment = await ctx.db.get(row._id);
    if (!comment || comment.movedToMessageId !== undefined) return;
    await moveTaskComments(ctx, comment.taskId);
  },
});

/** Points comment notifications at the moved replies' thread (`retargetCommentNotification`). */
export const retargetCommentNotifications = dataMigrations.define({
  table: "notifications",
  migrateOne: async (ctx, notification) => {
    await retargetCommentNotification(ctx, notification);
  },
});

/** Task reactions are gone with comments. */
export const dropTaskReactions = dataMigrations.define({
  table: "taskReactions",
  migrateOne: async (ctx, reaction) => {
    await ctx.db.delete(reaction._id);
  },
});

/** Task comment drafts are gone with comments. */
export const dropTaskCommentDrafts = dataMigrations.define({
  table: "drafts",
  migrateOne: async (ctx, draft) => {
    if (draft.kind === "taskComment") await ctx.db.delete(draft._id);
  },
});

/**
 * B10, in order: comments to replies, then their notifications, reactions
 * and drafts. Run once after the deploy:
 *
 *   npx convex run dataMigrations:runCommentsToReplies --prod
 */
export const runCommentsToReplies = dataMigrations.runner([
  internal.dataMigrations.commentsToReplies,
  internal.dataMigrations.retargetCommentNotifications,
  internal.dataMigrations.dropTaskReactions,
  internal.dataMigrations.dropTaskCommentDrafts,
]);

/** Deletes the moved task comments (`drainMovedTaskComment`). */
export const drainTaskComments = dataMigrations.define({
  table: "taskComments",
  migrateOne: async (ctx, comment) => {
    await drainMovedTaskComment(ctx, comment);
  },
});

/** Deletes every doc comment (none in prod on 15 December 2026). */
export const drainDocComments = dataMigrations.define({
  table: "docComments",
  migrateOne: async (ctx, comment) => {
    await ctx.db.delete(comment._id);
  },
});

/** Unsets `docs.pendingAgentCommentIds`, which nothing writes any more. */
export const clearDocPendingAgentComments = dataMigrations.define({
  table: "docs",
  migrateOne: async (ctx, doc) => {
    if (doc.pendingAgentCommentIds !== undefined) {
      await ctx.db.patch(doc._id, { pendingAgentCommentIds: undefined });
    }
  },
});

/** Deletes the notifications `retargetCommentNotifications` left (`dropStaleCommentNotification`). */
export const dropStaleCommentNotifications = dataMigrations.define({
  table: "notifications",
  migrateOne: async (ctx, notification) => {
    await dropStaleCommentNotification(ctx, notification);
  },
});

/** Deletes the drafts that hold a task comment field (`dropCommentDraft`). */
export const dropCommentDrafts = dataMigrations.define({
  table: "drafts",
  migrateOne: async (ctx, draft) => {
    await dropCommentDraft(ctx, draft);
  },
});

/**
 * Clears what is left of comments, so the cleanup PR can drop the
 * `taskComments` and `docComments` tables and the comment fields. Run once
 * after `runCommentsToReplies` finished:
 *
 *   npx convex run dataMigrations:runClearCommentData --prod
 */
export const runClearCommentData = dataMigrations.runner([
  internal.dataMigrations.drainTaskComments,
  internal.dataMigrations.drainDocComments,
  internal.dataMigrations.clearDocPendingAgentComments,
  internal.dataMigrations.dropStaleCommentNotifications,
  internal.dataMigrations.dropCommentDrafts,
]);

/**
 * B11: every standalone quick task becomes a standalone session
 * (`quickTaskToSession`): its session's owner, its record's origin, its PR
 * rows and its chat's docs, artifacts and log entries move; a live quick
 * task with no session gets one. Project tasks and drafts stay. Safe to
 * re-run: a converted task has `origin: "session"` and is skipped. Run once
 * after the deploy, after B10's `runCommentsToReplies`:
 *
 *   npx convex run dataMigrations:quickTasksToSessions --prod
 */
export const quickTasksToSessions = dataMigrations.define({
  table: "agentTasks",
  batchSize: 10,
  migrateOne: async (ctx, task) => {
    if (task.projectId !== undefined || task.origin === "session") return;
    await quickTaskToSession(ctx, task._id);
  },
});
