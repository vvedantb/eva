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
import { backfilledCloseTimes } from "./_agentTasks/closeTimes";
import { isLivePrState } from "@eva/shared";
import { simpleViewFlagsPatch } from "@eva/shared/simpleView";
import { branchMerged } from "./_agentTasks/reopen";
import { settleTaskPrs, taskRunPending } from "./_agentTasks/settle";
import {
  archivedSessionTaskStatus,
  ensureSessionTask,
} from "./_sessions/sessionTask";
import { archiveSession } from "./_sessions/archive";
import { ensureWorkSession } from "./_sessions/ownedSession";
import { findWorkSession } from "./_sessions/owner";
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
 * B1, part 1: every standalone session gets its task record (status, the
 * Board card). A live session is Code review; an archived one is Done when a
 * PR merged, else Cancelled. Skips deleted sessions and ones that have a
 * record. Safe to re-run.
 */
export const sessionTaskRecords = dataMigrations.define({
  table: "sessions",
  migrateOne: async (ctx, session) => {
    if (session.owner.kind !== "standalone" || session.owner.taskId) return;
    if (session.deletedAt !== undefined) return;
    await ensureSessionTask(
      ctx,
      session,
      session.archive === undefined
        ? "code_review"
        : archivedSessionTaskStatus(session.prState),
    );
  },
});

/**
 * B1, part 2: every quick task (no project, not a draft) gets its session, so
 * `/quick-tasks/N` can redirect to `/sessions/<its number>`. The session of an
 * archived, done or cancelled task starts archived. A task that has a
 * session is left alone. Safe to re-run.
 */
export const quickTaskSessions = dataMigrations.define({
  table: "agentTasks",
  migrateOne: async (ctx, task) => {
    if (task.projectId !== undefined || task.status === "draft") return;
    if (await findWorkSession(ctx.db, task)) return;
    const { session } = await ensureWorkSession(ctx, { kind: "task", task });
    const finished =
      task.archivedAt !== undefined ||
      task.status === "done" ||
      task.status === "cancelled";
    if (finished) await archiveSession(ctx, session);
  },
});

/**
 * Runs both B1 backfills in order, once after the B1 deploy:
 *
 *   npx convex run dataMigrations:b1SessionRecords '{dryRun: true}' --prod
 *   npx convex run dataMigrations:b1SessionRecords --prod
 */
export const b1SessionRecords = dataMigrations.runner([
  internal.dataMigrations.sessionTaskRecords,
  internal.dataMigrations.quickTaskSessions,
]);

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
