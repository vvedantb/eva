import { listFinishedTaskRuns } from "./_agentTasks/taskRunStatus";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalQuery, type DatabaseReader } from "./_generated/server";
import { authQuery, hasRepoAccess } from "./functions";
import { filterUnarchived } from "./numId";
import { loadLastSeenAt } from "./_users/lastSeen";
import { isStandaloneSession } from "./_sessions/owner";
import { pagedReader, readAllPages, READ_PAGE_SIZE } from "./_shared/readLimits";

type RepoId = Id<"githubRepos">;

const repoIdsArg = v.array(v.id("githubRepos"));

async function accessibleRepoIds(
  db: DatabaseReader,
  repoIds: RepoId[],
  userId: Id<"users">,
): Promise<RepoId[]> {
  const unique = [...new Set(repoIds)];
  const allowed = await Promise.all(
    unique.map((repoId) => hasRepoAccess(db, repoId, userId)),
  );
  return unique.filter((_, i) => allowed[i]);
}

async function readEachApp<T>(
  repoIds: RepoId[],
  read: (repoId: RepoId) => Promise<T[]>,
): Promise<T[]> {
  return (await Promise.all(repoIds.map(read))).flat();
}

function readTasksByRepo(db: DatabaseReader, repoId: RepoId) {
  return readAllPages((cursor) =>
    pagedReader(db)
      .query("agentTasks")
      .withIndex("by_repo", (q) => q.eq("repoId", repoId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
}

function readTasksUpdatedSince(
  db: DatabaseReader,
  repoId: RepoId,
  updatedSince: number,
) {
  return readAllPages((cursor) =>
    pagedReader(db)
      .query("agentTasks")
      .withIndex("by_repo_and_updatedAt", (q) =>
        q.eq("repoId", repoId).gte("updatedAt", updatedSince),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
}

function readTasksByStatus(
  db: DatabaseReader,
  repoId: RepoId,
  status: "done" | "cancelled",
) {
  return readAllPages((cursor) =>
    pagedReader(db)
      .query("agentTasks")
      .withIndex("by_repo_and_status", (q) =>
        q.eq("repoId", repoId).eq("status", status),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
}

function readProjectsByRepo(
  db: DatabaseReader,
  repoId: RepoId,
  createdSince: number | undefined,
) {
  return readAllPages((cursor) =>
    pagedReader(db)
      .query("projects")
      .withIndex("by_repo", (q) =>
        createdSince === undefined
          ? q.eq("repoId", repoId)
          : q.eq("repoId", repoId).gte("_creationTime", createdSince),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
}

async function readStandaloneSessionsByRepo(
  db: DatabaseReader,
  repoId: RepoId,
  createdSince: number | undefined,
) {
  const sessions = await readAllPages((cursor) =>
    pagedReader(db)
      .query("sessions")
      .withIndex("by_repo", (q) =>
        createdSince === undefined
          ? q.eq("repoId", repoId)
          : q.eq("repoId", repoId).gte("_creationTime", createdSince),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  return sessions.filter(isStandaloneSession);
}

async function readActiveStandaloneSessions(db: DatabaseReader, repoId: RepoId) {
  const sessions = await readAllPages((cursor) =>
    pagedReader(db)
      .query("sessions")
      .withIndex("by_repo_and_status", (q) =>
        q.eq("repoId", repoId).eq("status", "active"),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  return sessions.filter(isStandaloneSession);
}

function readTaskPullRequests(db: DatabaseReader, taskId: Id<"agentTasks">) {
  return readAllPages((cursor) =>
    pagedReader(db)
      .query("pullRequests")
      .withIndex("by_task", (q) => q.eq("owner.taskId", taskId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
}

/**
 * Sidebar cook-rate strip: done + cancelled task counts only.
 *
 * RepoStatsSummary used to subscribe to `getImpactStats` with no time window,
 * which collected every session, project, task, and fat agentRun (logs) for
 * the repo on every sidebar mount. This query only needs two status indexes.
 */
export const getShipRateStats = authQuery({
  args: {
    repoId: v.id("githubRepos"),
  },
  returns: v.object({
    tasksRan: v.number(),
    shipRate: v.number(),
  }),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) {
      return { tasksRan: 0, shipRate: 0 };
    }
    const [doneDocs, cancelledDocs] = await Promise.all([
      readTasksByStatus(ctx.db, args.repoId, "done"),
      readTasksByStatus(ctx.db, args.repoId, "cancelled"),
    ]);
    const done = filterUnarchived(doneDocs).length;
    const cancelled = filterUnarchived(cancelledDocs).length;
    const tasksRan = done + cancelled;
    return {
      tasksRan,
      shipRate: tasksRan > 0 ? Math.round((done / tasksRan) * 100) : 0,
    };
  },
});

/**
 * Returns aggregate impact metrics across the given apps, with optional
 * period comparison. Each task, session and project belongs to one app, and
 * PRs count once by URL, so joining apps never double counts.
 *
 * The comparison window is the caller's to supply. Deriving it here from
 * `Date.now()` looked simpler and was wrong: Convex invalidates a query on its
 * data, never on the clock, so the "previous period" stayed pinned to whenever
 * the result was first computed.
 */
export const getImpactStats = authQuery({
  args: {
    repoIds: repoIdsArg,
    startTime: v.optional(v.number()),
    previousStartTime: v.optional(v.number()),
  },
  returns: v.object({
    prsShipped: v.number(),
    tasksRan: v.number(),
    totalSessions: v.number(),
    sessionsWithPr: v.number(),
    shipRate: v.number(),
    tasksCompleted: v.number(),
    prsMerged: v.number(),
    mergeRate: v.number(),
    medianTimeToPrMs: v.optional(v.number()),
    firstTryRate: v.number(),
    agentWorkMs: v.number(),
    prevPrsShipped: v.optional(v.number()),
    prevTasksRan: v.optional(v.number()),
    prevTasksCompleted: v.optional(v.number()),
    prevShipRate: v.optional(v.number()),
    prevPrsMerged: v.optional(v.number()),
    prevFirstTryRate: v.optional(v.number()),
  }),
  handler: async (ctx, args) => {
    const repoIds = await accessibleRepoIds(ctx.db, args.repoIds, ctx.userId);
    if (repoIds.length === 0) {
      return {
        prsShipped: 0,
        tasksRan: 0,
        totalSessions: 0,
        sessionsWithPr: 0,
        shipRate: 0,
        tasksCompleted: 0,
        prsMerged: 0,
        mergeRate: 0,
        medianTimeToPrMs: undefined,
        firstTryRate: 0,
        agentWorkMs: 0,
      };
    }
    const startTime = args.startTime;
    const rangeStart =
      args.previousStartTime !== undefined
        ? args.previousStartTime
        : args.startTime;

    const [sessions, allTasks, projects] = await Promise.all([
      readEachApp(repoIds, (repoId) =>
        readStandaloneSessionsByRepo(ctx.db, repoId, rangeStart),
      ),
      readEachApp(repoIds, (repoId) =>
        rangeStart === undefined
          ? readTasksByRepo(ctx.db, repoId)
          : readTasksUpdatedSince(ctx.db, repoId, rangeStart),
      ),
      readEachApp(repoIds, (repoId) =>
        readProjectsByRepo(ctx.db, repoId, rangeStart),
      ),
    ]);

    const tasksNeedingRuns = allTasks.filter((task) => task.status !== "draft");
    const runsByTaskId = new Map<
      string,
      Array<{ startedAt?: number; finishedAt?: number }>
    >();
    const prsByTaskId = new Map<
      string,
      Array<{ prUrl: string; createdAt: number }>
    >();
    await Promise.all(
      tasksNeedingRuns.map(async (task) => {
        const [runs, prs] = await Promise.all([
          listFinishedTaskRuns(ctx.db, task),
          readTaskPullRequests(ctx.db, task._id),
        ]);
        runsByTaskId.set(
          task._id,
          runs.map((run) => ({
            startedAt: run.startedAt,
            finishedAt: run.finishedAt,
          })),
        );
        prsByTaskId.set(
          task._id,
          prs.map((pr) => ({ prUrl: pr.prUrl, createdAt: pr.createdAt })),
        );
      }),
    );

    function median(values: number[]): number | undefined {
      if (values.length === 0) return undefined;
      const sorted = [...values].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 === 1
        ? sorted[mid]
        : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
    }

    function computeStats(from: number | undefined) {
      const prUrls = new Set<string>();
      const sessionPrUrls = new Set<string>();
      const mergedPrUrls = new Set<string>();
      const filtered =
        from !== undefined
          ? sessions.filter((s) => s._creationTime >= from)
          : sessions;
      let withPr = 0;
      for (const s of filtered) {
        if (s.prUrl) {
          withPr++;
          prUrls.add(s.prUrl);
          sessionPrUrls.add(s.prUrl);
          if (s.prState === "merged") mergedPrUrls.add(s.prUrl);
        }
      }
      let done = 0;
      let cancelled = 0;
      let doneWithRuns = 0;
      let firstTryTasks = 0;
      let agentWorkMs = 0;
      const timeToPrMs: number[] = [];
      for (const task of allTasks) {
        if (from !== undefined && task.updatedAt < from) continue;
        const runs = runsByTaskId.get(task._id) ?? [];
        if (task.status === "done") {
          done++;
          if (runs.length > 0) {
            doneWithRuns++;
            if (runs.length === 1) firstTryTasks++;
          }
        } else if (task.status === "cancelled") cancelled++;
        let firstPrAt: number | undefined;
        for (const pr of prsByTaskId.get(task._id) ?? []) {
          prUrls.add(pr.prUrl);
          if (firstPrAt === undefined || pr.createdAt < firstPrAt) {
            firstPrAt = pr.createdAt;
          }
        }
        for (const run of runs) {
          if (
            run.startedAt !== undefined &&
            run.finishedAt !== undefined &&
            (from === undefined || run.finishedAt >= from)
          ) {
            agentWorkMs += Math.max(0, run.finishedAt - run.startedAt);
          }
        }
        if (firstPrAt !== undefined) {
          timeToPrMs.push(Math.max(0, firstPrAt - task.createdAt));
        }
      }
      const filteredProjects =
        from !== undefined
          ? projects.filter((p) => p._creationTime >= from)
          : projects;
      for (const p of filteredProjects) {
        if (p.prUrl) prUrls.add(p.prUrl);
      }
      const tasksRan = done + cancelled;
      const rate = tasksRan > 0 ? Math.round((done / tasksRan) * 100) : 0;
      return {
        prsShipped: prUrls.size,
        tasksRan,
        totalSessions: filtered.length,
        sessionsWithPr: withPr,
        shipRate: rate,
        tasksCompleted: done,
        prsMerged: mergedPrUrls.size,
        mergeRate:
          sessionPrUrls.size > 0
            ? Math.round((mergedPrUrls.size / sessionPrUrls.size) * 100)
            : 0,
        medianTimeToPrMs: median(timeToPrMs),
        firstTryRate:
          doneWithRuns > 0
            ? Math.round((firstTryTasks / doneWithRuns) * 100)
            : 0,
        agentWorkMs,
        internal: { doneWithRuns, firstTryTasks },
      };
    }

    const { internal: currentInternal, ...current } = computeStats(startTime);

    if (startTime !== undefined && args.previousStartTime !== undefined) {
      const prev = computeStats(args.previousStartTime);
      const prevTasksCompleted = prev.tasksCompleted - current.tasksCompleted;
      const prevTasksRan = prev.tasksRan - current.tasksRan;
      const prevDoneWithRuns =
        prev.internal.doneWithRuns - currentInternal.doneWithRuns;
      const prevFirstTryTasks =
        prev.internal.firstTryTasks - currentInternal.firstTryTasks;
      return {
        ...current,
        prevPrsShipped: prev.prsShipped - current.prsShipped,
        prevTasksRan,
        prevTasksCompleted,
        prevShipRate:
          prevTasksRan > 0
            ? Math.round((prevTasksCompleted / prevTasksRan) * 100)
            : 0,
        prevPrsMerged: prev.prsMerged - current.prsMerged,
        prevFirstTryRate:
          prevDoneWithRuns > 0
            ? Math.round((prevFirstTryTasks / prevDoneWithRuns) * 100)
            : 0,
      };
    }

    return current;
  },
});

/**
 * Returns the count of users with active sessions in the repo within the last
 * five minutes of `now`.
 *
 * `now` is an argument because a query that reads the clock keeps serving the
 * first answer it computed — the count would freeze while still claiming to
 * cover the last five minutes. Callers pass a timestamp quantized to a minute,
 * which keeps the result cacheable for that minute.
 */
export const getActiveUsers = authQuery({
  args: {
    repoId: v.id("githubRepos"),
    now: v.number(),
  },
  returns: v.object({
    count: v.number(),
  }),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) {
      return { count: 0 };
    }
    const fiveMinAgo = args.now - 300_000;
    const activeSessions = await readActiveStandaloneSessions(
      ctx.db,
      args.repoId,
    );

    const repoUserIds = [
      ...new Set<Id<"users">>(activeSessions.map((session) => session.userId)),
    ];
    const lastSeenAts = await Promise.all(
      repoUserIds.map((id) => loadLastSeenAt(ctx.db, id)),
    );
    const activeCount = lastSeenAts.filter(
      (lastSeenAt) => lastSeenAt !== undefined && lastSeenAt >= fiveMinAgo,
    ).length;
    return { count: activeCount };
  },
});

/**
 * Returns time-bucketed activity data (tasks, runs, sessions, PRs, active
 * users) for charting, covering `startTime` through `endTime`.
 *
 * `endTime` is the caller's rather than `Date.now()`: the bucket list is part of
 * the cached result, so a clock read here would keep returning the buckets that
 * existed when the chart was first drawn.
 */
export const getActivityTimeline = authQuery({
  args: {
    repoIds: repoIdsArg,
    startTime: v.number(),
    endTime: v.number(),
    bucketSizeMs: v.number(),
  },
  returns: v.array(
    v.object({
      date: v.number(),
      tasks: v.number(),
      tasksCompleted: v.number(),
      runs: v.number(),
      sessions: v.number(),
      sessionsWithPr: v.number(),
      activeUsers: v.number(),
      prsShipped: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const repoIds = await accessibleRepoIds(ctx.db, args.repoIds, ctx.userId);
    if (repoIds.length === 0) return [];
    const buckets: Record<
      number,
      {
        tasks: number;
        tasksCompleted: number;
        runs: number;
        sessions: number;
        sessionsWithPr: number;
        prsShipped: number;
      }
    > = {};
    const activeUsersByBucket: Record<number, Set<Id<"users">>> = {};
    for (let t = args.startTime; t <= args.endTime; t += args.bucketSizeMs) {
      buckets[t] = {
        tasks: 0,
        tasksCompleted: 0,
        runs: 0,
        sessions: 0,
        sessionsWithPr: 0,
        prsShipped: 0,
      };
      activeUsersByBucket[t] = new Set<Id<"users">>();
    }
    const getBucket = (timestamp: number) => {
      const bucketStart =
        Math.floor((timestamp - args.startTime) / args.bucketSizeMs) *
          args.bucketSizeMs +
        args.startTime;
      return bucketStart;
    };
    const tasks = await readEachApp(repoIds, (repoId) =>
      readTasksByRepo(ctx.db, repoId),
    );
    for (const task of tasks) {
      if (task.createdAt >= args.startTime) {
        const bucket = getBucket(task.createdAt);
        if (buckets[bucket]) buckets[bucket].tasks++;
      }
      if (task.status === "done" && task.updatedAt >= args.startTime) {
        const bucket = getBucket(task.updatedAt);
        if (buckets[bucket]) buckets[bucket].tasksCompleted++;
      }
    }
    const allTaskRuns = await Promise.all(
      tasks.map((task) => listFinishedTaskRuns(ctx.db, task)),
    );
    for (const runs of allTaskRuns) {
      for (const run of runs) {
        if (run.startedAt >= args.startTime) {
          const bucket = getBucket(run.startedAt);
          if (buckets[bucket]) buckets[bucket].runs++;
        }
      }
    }
    const allTaskPrs = await Promise.all(
      tasks.map((task) => readTaskPullRequests(ctx.db, task._id)),
    );
    for (const prs of allTaskPrs) {
      for (const pr of prs) {
        if (pr.createdAt < args.startTime) continue;
        const bucket = getBucket(pr.createdAt);
        if (buckets[bucket]) buckets[bucket].prsShipped++;
      }
    }
    const [windowSessions, activeSessions] = await Promise.all([
      readEachApp(repoIds, (repoId) =>
        readStandaloneSessionsByRepo(ctx.db, repoId, args.startTime),
      ),
      readEachApp(repoIds, (repoId) =>
        readActiveStandaloneSessions(ctx.db, repoId),
      ),
    ]);
    for (const session of windowSessions) {
      const bucket = getBucket(session._creationTime);
      if (buckets[bucket]) {
        buckets[bucket].sessions++;
        if (session.prUrl) {
          buckets[bucket].prsShipped++;
          buckets[bucket].sessionsWithPr++;
        }
      }
    }
    const usersInActiveSessions = new Set<Id<"users">>(
      activeSessions.map((session) => session.userId),
    );
    const activeSessionUserIds = [...usersInActiveSessions];
    const lastSeenAts = await Promise.all(
      activeSessionUserIds.map((id) => loadLastSeenAt(ctx.db, id)),
    );
    for (let i = 0; i < activeSessionUserIds.length; i++) {
      const lastSeenAt = lastSeenAts[i];
      if (lastSeenAt !== undefined && lastSeenAt >= args.startTime) {
        const bucket = getBucket(lastSeenAt);
        const bucketUsers = activeUsersByBucket[bucket];
        if (bucketUsers) {
          bucketUsers.add(activeSessionUserIds[i]);
        }
      }
    }
    return Object.entries(buckets)
      .map(([date, data]) => ({
        date: Number(date),
        ...data,
        activeUsers: activeUsersByBucket[Number(date)]?.size ?? 0,
      }))
      .sort((a, b) => a.date - b.date);
  },
});

/**
 * PR numbers Eva opened in a repo, for `getEvaMergeShare`. Every
 * `pullRequests` row sits on an Eva branch, so the table is the list.
 */
export const listEvaPrNumbers = internalQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(v.number()),
  handler: async (ctx, args) => {
    const rows = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("pullRequests")
        .withIndex("by_repo_and_head_branch", (q) =>
          q.eq("repoId", args.repoId),
        )
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    return rows.map((row) => row.prNumber);
  },
});

/**
 * Returns daily completed-task and successful-run counts for rendering an
 * activity heatmap, from `startTime` onwards.
 *
 * `startTime` is required because the default it replaced was `Date.now()` less
 * a year: a cached result kept the window anchored to the day it was first
 * computed, so the heatmap silently stopped advancing.
 */
export const getActivityHeatmap = authQuery({
  args: {
    repoIds: repoIdsArg,
    startTime: v.number(),
  },
  returns: v.array(
    v.object({
      date: v.string(),
      count: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const repoIds = await accessibleRepoIds(ctx.db, args.repoIds, ctx.userId);
    if (repoIds.length === 0) return [];

    const cutoff = args.startTime;

    const tasks = await readEachApp(repoIds, (repoId) =>
      readTasksUpdatedSince(ctx.db, repoId, cutoff),
    );

    const dailyCounts = new Map<string, number>();
    for (const task of tasks) {
      if (task.status !== "done") continue;
      const day = new Date(task.updatedAt).toISOString().slice(0, 10);
      dailyCounts.set(day, (dailyCounts.get(day) ?? 0) + 1);
    }

    const runs = await Promise.all(
      tasks.map((task) => listFinishedTaskRuns(ctx.db, task)),
    );
    for (const taskRuns of runs) {
      for (const run of taskRuns) {
        if (run.succeeded && run.finishedAt >= cutoff) {
          const day = new Date(run.finishedAt).toISOString().slice(0, 10);
          dailyCounts.set(day, (dailyCounts.get(day) ?? 0) + 1);
        }
      }
    }

    return [...dailyCounts.entries()]
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date));
  },
});

/** Returns the top 5 users ranked by PRs created and tasks completed across the given apps. */
export const getLeaderboard = authQuery({
  args: {
    repoIds: repoIdsArg,
    startTime: v.optional(v.number()),
  },
  returns: v.array(
    v.object({
      userId: v.id("users"),
      fullName: v.optional(v.string()),
      tasksCompleted: v.number(),
      prsCreated: v.number(),
      sessionsWithPr: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const repoIds = await accessibleRepoIds(ctx.db, args.repoIds, ctx.userId);
    if (repoIds.length === 0) return [];
    const startTime = args.startTime;
    const filteredTasks = await readEachApp(repoIds, (repoId) =>
      startTime === undefined
        ? readTasksByRepo(ctx.db, repoId)
        : readTasksUpdatedSince(ctx.db, repoId, startTime),
    );
    const userStats = new Map<
      Id<"users">,
      { tasksCompleted: number; prsCreated: number; sessionsWithPr: number }
    >();
    const tasksWithCreator = filteredTasks.filter((t) => t.createdBy);
    const leaderboardPrs = await Promise.all(
      tasksWithCreator.map((task) => readTaskPullRequests(ctx.db, task._id)),
    );
    for (let i = 0; i < tasksWithCreator.length; i++) {
      const task = tasksWithCreator[i];
      if (!task.createdBy) continue;
      const cur = userStats.get(task.createdBy) ?? {
        tasksCompleted: 0,
        prsCreated: 0,
        sessionsWithPr: 0,
      };
      if (task.status === "done") cur.tasksCompleted++;
      const prs = leaderboardPrs[i];
      cur.prsCreated +=
        startTime !== undefined
          ? prs.filter((pr) => pr.createdAt >= startTime).length
          : prs.length;
      userStats.set(task.createdBy, cur);
    }
    const filteredSessions = await readEachApp(repoIds, (repoId) =>
      readStandaloneSessionsByRepo(ctx.db, repoId, startTime),
    );
    for (const session of filteredSessions) {
      if (session.prUrl) {
        const cur = userStats.get(session.userId) ?? {
          tasksCompleted: 0,
          prsCreated: 0,
          sessionsWithPr: 0,
        };
        cur.sessionsWithPr++;
        userStats.set(session.userId, cur);
      }
    }
    const userStatEntries = [...userStats.entries()];
    const leaderboardUsers = await Promise.all(
      userStatEntries.map(([userId]) => ctx.db.get(userId)),
    );
    const leaderboard = userStatEntries
      .map(([userId, stats], i) => {
        const user = leaderboardUsers[i];
        if (!user?.clerkId) return null;
        return {
          userId,
          fullName: user.fullName,
          ...stats,
        };
      })
      .filter((entry): entry is Exclude<typeof entry, null> => entry !== null);
    return leaderboard
      .sort(
        (a, b) =>
          b.prsCreated - a.prsCreated || b.tasksCompleted - a.tasksCompleted,
      )
      .slice(0, 5);
  },
});
