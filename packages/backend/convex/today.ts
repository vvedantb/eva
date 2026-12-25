import { v } from "convex/values";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { mergedStream, stream } from "convex-helpers/server/stream";
import schema from "./schema";
import type { Doc, Id } from "./_generated/dataModel";
import type { DatabaseReader } from "./_generated/server";
import { authMutation, authQuery, hasRepoAccess } from "./functions";
import { filterActiveEntities } from "./numId";
import { DAILY_STANDUP_KEY } from "./_automations/systemAutomations";
import { pagedReader, readAllPages, READ_PAGE_SIZE } from "./_shared/readLimits";

const ENTRY_LIMIT = 31;
const PAGE_LIMIT = 20;
const MAX_REPOS = 100;

async function findStandupAutomation(
  db: DatabaseReader,
  repoId: Id<"githubRepos">,
): Promise<Doc<"automations"> | null> {
  const rows = filterActiveEntities(
    await readAllPages((cursor) =>
      pagedReader(db)
        .query("automations")
        .withIndex("by_repo", (q) => q.eq("repoId", repoId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
  );
  return rows.find((row) => row.systemKey === DAILY_STANDUP_KEY) ?? null;
}

type StandupEntry = {
  id: Id<"automationRuns">;
  content: string;
  publishedAt: number;
};

function successfulRuns(db: DatabaseReader, automationId: Id<"automations">) {
  return db
    .query("automationRuns")
    .withIndex("by_automation_and_status", (q) =>
      q.eq("automationId", automationId).eq("status", "success"),
    )
    .order("desc");
}

function toStandupEntry(run: Doc<"automationRuns">): StandupEntry | null {
  return run.resultSummary && run.finishedAt
    ? { id: run._id, content: run.resultSummary, publishedAt: run.finishedAt }
    : null;
}

async function publishedStandups(
  db: DatabaseReader,
  automationId: Id<"automations">,
): Promise<StandupEntry[]> {
  const runs = await successfulRuns(db, automationId).take(ENTRY_LIMIT);
  return runs.map(toStandupEntry).filter((entry) => entry !== null);
}

async function latestStandup(
  db: DatabaseReader,
  automationId: Id<"automations">,
): Promise<StandupEntry | null> {
  let scanned = 0;
  for await (const run of successfulRuns(db, automationId)) {
    const entry = toStandupEntry(run);
    if (entry) return entry;
    scanned += 1;
    if (scanned === ENTRY_LIMIT) break;
  }
  return null;
}

function getStandupRead(
  db: DatabaseReader,
  userId: Id<"users">,
  repoId: Id<"githubRepos">,
): Promise<Doc<"standupReads"> | null> {
  return db
    .query("standupReads")
    .withIndex("by_user_repo", (q) =>
      q.eq("userId", userId).eq("repoId", repoId),
    )
    .unique();
}

/**
 * Today for this user: `enabled` while the standup automation is on (the tab
 * shows), and `unreadAt` — the newest standup's publish time while the user
 * has not opened Today since it landed, else null. A paused standup is never
 * unread, as its tab is hidden.
 */
export const standupStatus = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.object({
    enabled: v.boolean(),
    unreadAt: v.union(v.number(), v.null()),
  }),
  handler: async (ctx, args) => {
    const off = { enabled: false, unreadAt: null };
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return off;
    const automation = await findStandupAutomation(ctx.db, args.repoId);
    if (automation?.enabled !== true) return off;
    const [latest, read] = await Promise.all([
      latestStandup(ctx.db, automation._id),
      getStandupRead(ctx.db, ctx.userId, args.repoId),
    ]);
    const unread =
      latest !== null && latest.publishedAt > (read?.lastReadAt ?? 0);
    return { enabled: true, unreadAt: unread ? latest.publishedAt : null };
  },
});

/** The user opened Today: every standup published so far is now read. */
export const markStandupsRead = authMutation({
  args: { repoId: v.id("githubRepos") },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return null;
    const now = Date.now();
    const read = await getStandupRead(ctx.db, ctx.userId, args.repoId);
    if (read) {
      await ctx.db.patch(read._id, { lastReadAt: now });
    } else {
      await ctx.db.insert("standupReads", {
        userId: ctx.userId,
        repoId: args.repoId,
        lastReadAt: now,
      });
    }
    return null;
  },
});

/**
 * Every published standup of this repo, newest first, for the Today page.
 * Deliberately ignores `enabled` — pausing the automation hides the tab but
 * keeps the history reachable by URL.
 */
export const listStandups = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(
    v.object({
      id: v.id("automationRuns"),
      content: v.string(),
      publishedAt: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) {
      return [];
    }
    const automation = await findStandupAutomation(ctx.db, args.repoId);
    if (!automation) return [];

    return publishedStandups(ctx.db, automation._id);
  },
});

/**
 * One page of published standups across the given apps, newest first, for
 * the Today page's "Load older". "All apps" passes every app; the merge
 * orders posts across them. Ignores `enabled`, as `listStandups` does.
 */
export const listStandupPage = authQuery({
  args: {
    repoIds: v.array(v.id("githubRepos")),
    paginationOpts: paginationOptsValidator,
  },
  returns: paginationResultValidator(
    v.object({
      id: v.id("automationRuns"),
      repoId: v.id("githubRepos"),
      content: v.string(),
      publishedAt: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const repoIds = [...new Set(args.repoIds)].slice(0, MAX_REPOS);
    const automations = await Promise.all(
      repoIds.map(async (repoId) =>
        (await hasRepoAccess(ctx.db, repoId, ctx.userId))
          ? await findStandupAutomation(ctx.db, repoId)
          : null,
      ),
    );
    const repoByAutomation = new Map<string, Id<"githubRepos">>();
    automations.forEach((automation, i) => {
      if (automation) repoByAutomation.set(String(automation._id), repoIds[i]);
    });
    const live = automations.filter((automation) => automation !== null);
    if (live.length === 0) return { page: [], isDone: true, continueCursor: "" };
    const runs = await mergedStream(
      live.map((automation) =>
        stream(ctx.db, schema)
          .query("automationRuns")
          .withIndex("by_automation_and_status", (q) =>
            q.eq("automationId", automation._id).eq("status", "success"),
          )
          .order("desc"),
      ),
      ["_creationTime"],
    )
      .filterWith(
        async (run) =>
          run.resultSummary !== undefined && run.finishedAt !== undefined,
      )
      .paginate({
        ...args.paginationOpts,
        numItems: Math.min(args.paginationOpts.numItems, PAGE_LIMIT),
      });
    return {
      ...runs,
      page: runs.page.flatMap((run) => {
        const repoId = repoByAutomation.get(String(run.automationId));
        return repoId && run.resultSummary && run.finishedAt
          ? [
              {
                id: run._id,
                repoId,
                content: run.resultSummary,
                publishedAt: run.finishedAt,
              },
            ]
          : [];
      }),
    };
  },
});
