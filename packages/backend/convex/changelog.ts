import { v } from "convex/values";
import { paginationOptsValidator, paginationResultValidator, type GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc } from "./_generated/dataModel";
import { internalMutation, query } from "./_generated/server";
import { getCurrentUserId } from "./_auth/currentUser";
import { authMutation } from "./functions";
import { changelogVoteFields } from "./validators";
import {
  CHANGELOG_AUTOMATION_TITLE,
  changelogDisplayMarkdown,
  parseChangelog,
  tallyChangelogFeedback,
  type ChangelogFeedbackTally,
} from "./_changelog/entry";
import { publishedVideoUrl } from "./_automations/video";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "./_shared/readLimits";

/**
 * The changelog automation, found by title across every repo — there is exactly
 * one, and which repo owns it is an implementation detail of how it was set up.
 * `automations.create`/`update` reserve the title; on an older duplicate the
 * first row (oldest, by creation order) wins.
 */
export async function findChangelogAutomation(
  db: GenericDatabaseReader<DataModel>,
): Promise<Doc<"automations"> | null> {
  return db.query("automations")
    .withIndex("by_title", q => q.eq("title", CHANGELOG_AUTOMATION_TITLE))
    .first();
}

/**
 * Returns the latest successful changelog automation run and whether the
 * current user should see the popup (i.e. they haven't dismissed it yet).
 * Uses a plain query so it returns null for unauthenticated users instead
 * of throwing — this lets the component live in the root layout.
 */
export const getLatestChangelog = query({
  args: {},
  returns: v.union(
    v.object({
      show: v.boolean(),
      content: v.string(),
      publishedAt: v.number(),
      videoUrl: v.optional(v.string()),
    }),
    v.null(),
  ),
  handler: async (ctx) => {
    const userId = await getCurrentUserId(ctx);
    if (!userId) return null;

    const automation = await findChangelogAutomation(ctx.db);
    if (!automation) return null;

    const latestRun = await ctx.db
      .query("automationRuns")
      .withIndex("by_automation_and_status", (q) =>
        q.eq("automationId", automation._id).eq("status", "success"),
      )
      .order("desc")
      .first();

    if (!latestRun?.resultSummary || !latestRun.finishedAt) return null;

    const user = await ctx.db.get(userId);
    if (!user) return null;

    const dismissed = user.lastChangelogDismissedAt ?? 0;

    return {
      show: latestRun.finishedAt > dismissed,
      content: changelogDisplayMarkdown(latestRun.resultSummary),
      publishedAt: latestRun.finishedAt,
      videoUrl: await publishedVideoUrl(ctx.storage, latestRun),
    };
  },
});

const feedbackTallyValidator = v.object({
  topPick: v.object({ title: v.string(), up: v.number(), down: v.number() }),
  email: v.object({ love: v.number(), ok: v.number(), meh: v.number() }),
});

function canSeeChangelogFeedback(
  user: Doc<"users"> | null,
  automation: Doc<"automations">,
): boolean {
  return (
    user !== null &&
    (user.isAdmin === true || automation.createdBy === user._id)
  );
}

async function loadFeedbackTally(
  db: GenericDatabaseReader<DataModel>,
  run: Doc<"automationRuns">,
): Promise<ChangelogFeedbackTally | null> {
  const changelog = run.resultSummary
    ? parseChangelog(run.resultSummary)
    : null;
  if (!changelog) return null;
  const votes = await readAllPages((cursor) =>
    pagedReader(db)
      .query("changelogVotes")
      .withIndex("by_run_and_user_and_item", (q) => q.eq("runId", run._id))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  return tallyChangelogFeedback(changelog, votes);
}

/**
 * One page of published changelog entries, newest first, for `/whats-new`.
 * Plain query (like `getLatestChangelog`) so an unauthenticated render returns
 * an empty list rather than throwing while auth hydrates. `feedback` (email
 * vote counts) is only filled in for users who may see it.
 */
export const listChangelog = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({
      id: v.id("automationRuns"),
      content: v.string(),
      publishedAt: v.number(),
      videoUrl: v.optional(v.string()),
      feedback: v.optional(feedbackTallyValidator),
    }),
  ),
  handler: async (ctx, { paginationOpts }) => {
    const empty = { page: [], isDone: true, continueCursor: "" };
    const userId = await getCurrentUserId(ctx);
    if (!userId) return empty;

    const automation = await findChangelogAutomation(ctx.db);
    if (!automation) return empty;

    const [runs, user] = await Promise.all([
      ctx.db.query("automationRuns")
        .withIndex("by_automation_and_status", (q) =>
          q.eq("automationId", automation._id).eq("status", "success"),
        )
        .order("desc")
        .paginate({ ...paginationOpts, numItems: Math.min(50, paginationOpts.numItems) }),
      ctx.db.get(userId),
    ]);
    const showFeedback = canSeeChangelogFeedback(user, automation);
    const entries = await Promise.all(runs.page.map(async (run) => {
      if (!run.resultSummary || !run.finishedAt) return null;
      const [feedback, videoUrl] = await Promise.all([
        showFeedback ? loadFeedbackTally(ctx.db, run) : null,
        publishedVideoUrl(ctx.storage, run),
      ]);
      return {
        id: run._id,
        content: changelogDisplayMarkdown(run.resultSummary),
        publishedAt: run.finishedAt,
        videoUrl,
        ...(feedback ? { feedback } : {}),
      };
    }));
    return { ...runs, page: entries.filter(entry => entry !== null) };
  },
});

export const dismissChangelog = authMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await ctx.db.patch(ctx.userId, {
      lastChangelogDismissedAt: Date.now(),
    });
    return null;
  },
});

/**
 * Records one recipient's feedback on a changelog run (an item vote, or a
 * whole-email rating when `itemIndex` is absent), replacing any earlier one.
 * The HTTP route has already checked the link signature. Returns false when
 * the run or item no longer exists, so the route can say so.
 */
export const recordVote = internalMutation({
  args: {
    runId: v.string(),
    userId: v.string(),
    itemIndex: changelogVoteFields.itemIndex,
    vote: changelogVoteFields.vote,
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const runId = ctx.db.normalizeId("automationRuns", args.runId);
    const userId = ctx.db.normalizeId("users", args.userId);
    if (!runId || !userId) return false;
    const run = await ctx.db.get(runId);
    const changelog = run?.resultSummary
      ? parseChangelog(run.resultSummary)
      : null;
    if (!changelog) return false;
    if (
      args.itemIndex !== undefined &&
      args.itemIndex >= changelog.items.length
    )
      return false;

    const existing = await ctx.db
      .query("changelogVotes")
      .withIndex("by_run_and_user_and_item", (q) =>
        q
          .eq("runId", runId)
          .eq("userId", userId)
          .eq("itemIndex", args.itemIndex),
      )
      .unique();
    const updatedAt = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, { vote: args.vote, updatedAt });
    } else {
      await ctx.db.insert("changelogVotes", {
        runId,
        userId,
        itemIndex: args.itemIndex,
        vote: args.vote,
        updatedAt,
      });
    }
    return true;
  },
});
