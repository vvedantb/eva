import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { v } from "convex/values";
import { createNotification, remindNotification } from "../notifications";

/** A waiting item is raised again once it has waited this long since it arrived or was last raised. */
export const REMIND_AFTER_MS = 3 * 24 * 60 * 60 * 1000;
/** Items older than this are left alone: the sweep never digs up old history. */
export const REMIND_HORIZON_MS = 28 * 24 * 60 * 60 * 1000;

const MENTION_SCAN = 200;
const REPO_SCAN = 500;
const TASKS_PER_STATUS = 100;
const REVIEWER_SCAN = 200;
const REVIEW_STATUSES = ["code_review", "business_review"] as const;

/** Whether an item that arrived at `createdAt` (last raised at `remindedAt`) is due a reminder at `now`. */
export function reminderDue(
  item: { createdAt: number; remindedAt?: number },
  now: number,
): boolean {
  if (now - item.createdAt > REMIND_HORIZON_MS) return false;
  return now - (item.remindedAt ?? item.createdAt) >= REMIND_AFTER_MS;
}

/**
 * The daily 3-day reminder (`crons.ts`). Raises again what still waits on
 * someone: a mention nobody answered (it stays unread until its reader posts,
 * see `waitsForReply`), and a quick task in review whose reviewer has not
 * touched it. Each goes back to the top of the Inbox, unread, with push and
 * email by the person's settings. Bounded per run; safe to run twice.
 */
export const remindWaiting = internalMutation({
  args: {},
  returns: v.object({ mentions: v.number(), reviews: v.number() }),
  handler: async (ctx) => {
    const now = Date.now();
    const [mentions, reviews] = await Promise.all([
      remindMentions(ctx, now),
      remindReviews(ctx, now),
    ]);
    return { mentions, reviews };
  },
});

async function remindMentions(ctx: MutationCtx, now: number): Promise<number> {
  const waiting = await ctx.db
    .query("notifications")
    .withIndex("by_type_and_read_and_createdAt", (q) =>
      q
        .eq("type", "mention")
        .eq("read", false)
        .gte("createdAt", now - REMIND_HORIZON_MS)
        .lte("createdAt", now - REMIND_AFTER_MS),
    )
    .take(MENTION_SCAN);
  const due = waiting.filter(
    (row) => row.archivedAt === undefined && reminderDue(row, now),
  );
  await Promise.all(due.map((row) => remindNotification(ctx, row, now)));
  return due.length;
}

async function remindReviews(ctx: MutationCtx, now: number): Promise<number> {
  const repos = await ctx.db.query("githubRepos").take(REPO_SCAN);
  const perRepo = await Promise.all(
    repos.flatMap((repo) =>
      REVIEW_STATUSES.map((status) =>
        ctx.db
          .query("agentTasks")
          .withIndex("by_repo_status_and_archived", (q) =>
            q
              .eq("repoId", repo._id)
              .eq("status", status)
              .eq("archivedAt", undefined),
          )
          .take(TASKS_PER_STATUS),
      ),
    ),
  );
  // Quick tasks only: a project task's review is Eva's to chase. "Not
  // touched" is no update for 3 days (a comment or status change moves it).
  const stale = perRepo
    .flat()
    .filter(
      (task) =>
        task.projectId === undefined &&
        task.assignedTo !== undefined &&
        reminderDue({ createdAt: task.updatedAt }, now),
    );
  const reminded = await Promise.all(
    stale.map((task) => remindReviewer(ctx, task, now)),
  );
  return reminded.filter(Boolean).length;
}

/**
 * The reviewer's own item about the task: the latest "assigned" notification,
 * raised again when due; one is created when there is none.
 */
async function remindReviewer(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
  now: number,
): Promise<boolean> {
  const reviewer = task.assignedTo;
  if (reviewer === undefined) return false;
  const existing = await latestAssignedNotice(ctx, reviewer, task._id);
  if (existing) {
    // The task's age sets the horizon; the notice only spaces reminders 3 days apart.
    const lastRaised = existing.remindedAt ?? existing.createdAt;
    if (now - lastRaised < REMIND_AFTER_MS) return false;
    await remindNotification(ctx, existing, now);
    return true;
  }
  await createNotification(ctx, {
    userId: reviewer,
    type: "task_assigned",
    title: `Waiting for your review: "${task.title}"`,
    repoId: task.repoId,
    taskId: task._id,
  });
  return true;
}

async function latestAssignedNotice(
  ctx: MutationCtx,
  userId: Id<"users">,
  taskId: Id<"agentTasks">,
): Promise<Doc<"notifications"> | undefined> {
  const recent = await ctx.db
    .query("notifications")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .order("desc")
    .take(REVIEWER_SCAN);
  return recent.find(
    (row) =>
      row.type === "task_assigned" &&
      row.chatTarget === taskId &&
      row.archivedAt === undefined,
  );
}
