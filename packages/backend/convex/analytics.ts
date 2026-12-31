import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalQuery, type DatabaseReader } from "./_generated/server";
import { accessibleRepoIds, authQuery, hasRepoAccess } from "./functions";
import { loadLastSeenAt } from "./_users/lastSeen";
import { isStandaloneSession } from "./_sessions/owner";
import { pagedReader, readAllPages, READ_PAGE_SIZE } from "./_shared/readLimits";
import { countTaskRuns, readRepoTaskRuns } from "./_agentTasks/taskRuns";
import { asWorkSessions, type WorkSession } from "./_sessions/record";

type RepoId = Id<"githubRepos">;

const repoIdsArg = v.array(v.id("githubRepos"));


async function readEachApp<T>(
  repoIds: RepoId[],
  read: (repoId: RepoId) => Promise<T[]>,
): Promise<T[]> {
  return (await Promise.all(repoIds.map(read))).flat();
}

type WorkStat = {
  _id: Id<"sessions">;
  status: WorkSession["workStatus"];
  createdAt: number;
  updatedAt: number;
  createdBy: Id<"users">;
  merged: boolean;
};

function workStats(rows: Doc<"sessions">[]): WorkStat[] {
  return asWorkSessions(rows).map((session) => ({
    _id: session._id,
    status: session.workStatus,
    createdAt: session.createdAt ?? session._creationTime,
    updatedAt: session.updatedAt ?? session._creationTime,
    createdBy: session.createdBy ?? session.userId,
    merged: session.prState === "merged",
  }));
}

async function readImpactWork(db: DatabaseReader, repoIds: RepoId[], since: number | undefined) {
  if (since !== undefined) {
    const [sessions, tasks] = await Promise.all([
      readEachApp(repoIds, id => readStandaloneSessionsByRepo(db, id, since)),
      readEachApp(repoIds, id => readTasksUpdatedSince(db, id, since)),
    ]);
    return { sessions, tasks };
  }
  const rows = await readEachApp(repoIds, repoId =>
    readAllPages(cursor =>
      pagedReader(db).query("sessions")
        .withIndex("by_repo", q => q.eq("repoId", repoId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
  );
  return { sessions: rows.filter(isStandaloneSession), tasks: workStats(rows) };
}

async function readTasksUpdatedSince(
  db: DatabaseReader,
  repoId: RepoId,
  updatedSince: number,
) {
  return workStats(
    await readAllPages((cursor) =>
      pagedReader(db)
        .query("sessions")
        .withIndex("by_repo_and_updatedAt", (q) =>
          q.eq("repoId", repoId).gte("updatedAt", updatedSince),
        )
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
  );
}

async function readDoneTasks(db: DatabaseReader, repoId: RepoId): Promise<WorkStat[]> {
  return workStats(
    await readAllPages((cursor) =>
      pagedReader(db)
        .query("sessions")
        .withIndex("by_repo_workStatus_deleted_creator", (q) =>
          q.eq("repoId", repoId).eq("workStatus", "done").eq("deletedAt", undefined),
        )
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
  );
}

function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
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

type TaskPr = { sessionId: Id<"sessions">; prUrl: string; createdAt: number };

function prSessionId(pr: Doc<"pullRequests">): Id<"sessions"> | undefined {
  return pr.owner.kind === "session" && pr.owner.sessionRepoId === undefined
    ? pr.owner.sessionId
    : undefined;
}

async function readRepoTaskPrs(
  db: DatabaseReader,
  repoId: RepoId,
  since: number | undefined,
): Promise<TaskPr[]> {
  const rows = await readAllPages((cursor) =>
    pagedReader(db)
      .query("pullRequests")
      .withIndex("by_repo_and_createdAt", (q) =>
        since === undefined
          ? q.eq("repoId", repoId)
          : q.eq("repoId", repoId).gte("createdAt", since),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  return rows.flatMap((pr) => {
    const sessionId = prSessionId(pr);
    return sessionId === undefined
      ? []
      : [{ sessionId, prUrl: pr.prUrl, createdAt: pr.createdAt }];
  });
}

function groupByTask<T extends { sessionId?: Id<"sessions"> }>(
  rows: T[],
): Map<Id<"sessions">, T[]> {
  const byTask = new Map<Id<"sessions">, T[]>();
  for (const row of rows) {
    if (row.sessionId === undefined) continue;
    const list = byTask.get(row.sessionId);
    if (list) list.push(row);
    else byTask.set(row.sessionId, [row]);
  }
  return byTask;
}

/** Usage only needs the unique merged PRs from standalone sessions in this period. */
export const countMergedSessionPrs = authQuery({
  args: { repoIds: repoIdsArg, startTime: v.number() },
  returns: v.number(),
  handler: async (ctx, args) => {
    const repoIds = await accessibleRepoIds(ctx.db, args.repoIds, ctx.userId);
    const merged = await readEachApp(repoIds, repoId =>
      readAllPages(cursor =>
        pagedReader(ctx.db).query("sessions")
          .withIndex("by_repo_pr_state", q =>
            q.eq("repoId", repoId).eq("prState", "merged").gte("_creationTime", args.startTime),
          )
          .paginate({ cursor, numItems: READ_PAGE_SIZE }),
      ),
    );
    return new Set(merged.flatMap(row => row.prUrl && isStandaloneSession(row) ? [row.prUrl] : [])).size;
  },
});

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
    const done = await readDoneTasks(ctx.db, args.repoId);
    return {
      tasksRan: done.length,
      shipRate: percent(done.filter((task) => task.merged).length, done.length),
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

    const [{ sessions, tasks: allTasks }, projects, runs, prs] = await Promise.all([
      readImpactWork(ctx.db, repoIds, rangeStart),
      readEachApp(repoIds, (repoId) =>
        readProjectsByRepo(ctx.db, repoId, rangeStart),
      ),
      readEachApp(repoIds, (repoId) =>
        readRepoTaskRuns(ctx.db, repoId, "finishedAt", rangeStart),
      ),
      readEachApp(repoIds, (repoId) =>
        readRepoTaskPrs(ctx.db, repoId, rangeStart),
      ),
    ]);
    const doneTasks = allTasks.filter((task) => task.status === "done");
    const doneRunCounts = rangeStart === undefined
      ? undefined
      : await Promise.all(doneTasks.map((task) => countTaskRuns(ctx.db, task._id, 2)));
    const runsByTaskId = groupByTask(runs);
    const prsByTaskId = groupByTask(prs);
    const runCountByTaskId = new Map<Id<"sessions">, number>(
      doneTasks.map((task, i) => [
        task._id,
        doneRunCounts?.[i] ?? runsByTaskId.get(task._id)?.length ?? 0,
      ]),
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
      let shipped = 0;
      let doneWithRuns = 0;
      let firstTryTasks = 0;
      let agentWorkMs = 0;
      const timeToPrMs: number[] = [];
      for (const task of allTasks) {
        if (from !== undefined && task.updatedAt < from) continue;
        if (task.status === "done") {
          done++;
          if (task.merged) shipped++;
          const runCount = runCountByTaskId.get(task._id) ?? 0;
          if (runCount > 0) {
            doneWithRuns++;
            if (runCount === 1) firstTryTasks++;
          }
        }
        let firstPrAt: number | undefined;
        for (const pr of prsByTaskId.get(task._id) ?? []) {
          if (from !== undefined && pr.createdAt < from) continue;
          prUrls.add(pr.prUrl);
          if (firstPrAt === undefined || pr.createdAt < firstPrAt) {
            firstPrAt = pr.createdAt;
          }
        }
        for (const run of runsByTaskId.get(task._id) ?? []) {
          if (from === undefined || run.finishedAt >= from) {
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
      return {
        prsShipped: prUrls.size,
        tasksRan: done,
        totalSessions: filtered.length,
        sessionsWithPr: withPr,
        shipRate: percent(shipped, done),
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
        internal: { doneWithRuns, firstTryTasks, shipped },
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
          percent(prev.internal.shipped - currentInternal.shipped, prevTasksRan),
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
 * Per bucket from `startTime` to `endTime`: PRs shipped (task PRs plus
 * standalone sessions with a PR) and completed runs by type (`logs.entityType`).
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
      prsShipped: v.number(),
      runsByType: v.array(
        v.object({ entityType: v.string(), count: v.number() }),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const repoIds = await accessibleRepoIds(ctx.db, args.repoIds, ctx.userId);
    if (repoIds.length === 0) return [];
    const buckets = new Map<
      number,
      { prsShipped: number; runsByType: Map<string, number> }
    >();
    for (let t = args.startTime; t <= args.endTime; t += args.bucketSizeMs) {
      buckets.set(t, { prsShipped: 0, runsByType: new Map() });
    }
    const bucketAt = (timestamp: number) =>
      buckets.get(
        Math.floor((timestamp - args.startTime) / args.bucketSizeMs) *
          args.bucketSizeMs +
          args.startTime,
      );
    const [prs, sessions, logs] = await Promise.all([
      readEachApp(repoIds, (repoId) =>
        readRepoTaskPrs(ctx.db, repoId, args.startTime),
      ),
      readEachApp(repoIds, (repoId) =>
        readStandaloneSessionsByRepo(ctx.db, repoId, args.startTime),
      ),
      readEachApp(repoIds, (repoId) =>
        readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("logs")
            .withIndex("by_repo_and_created", (q) =>
              q
                .eq("repoId", repoId)
                .gte("createdAt", args.startTime)
                .lte("createdAt", args.endTime),
            )
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        ),
      ),
    ]);
    for (const pr of prs) {
      const bucket = bucketAt(pr.createdAt);
      if (bucket) bucket.prsShipped++;
    }
    for (const session of sessions) {
      const bucket = session.prUrl ? bucketAt(session._creationTime) : undefined;
      if (bucket) bucket.prsShipped++;
    }
    for (const entry of logs) {
      const bucket = bucketAt(entry.createdAt);
      if (!bucket) continue;
      bucket.runsByType.set(
        entry.entityType,
        (bucket.runsByType.get(entry.entityType) ?? 0) + 1,
      );
    }
    return Array.from(buckets, ([date, bucket]) => ({
      date,
      prsShipped: bucket.prsShipped,
      runsByType: Array.from(bucket.runsByType, ([entityType, count]) => ({
        entityType,
        count,
      })),
    }));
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

    const [tasks, runs] = await Promise.all([
      readEachApp(repoIds, (repoId) =>
        readTasksUpdatedSince(ctx.db, repoId, cutoff),
      ),
      readEachApp(repoIds, (repoId) =>
        readRepoTaskRuns(ctx.db, repoId, "finishedAt", cutoff),
      ),
    ]);

    const dailyCounts = new Map<string, number>();
    for (const task of tasks) {
      if (task.status !== "done") continue;
      const day = new Date(task.updatedAt).toISOString().slice(0, 10);
      dailyCounts.set(day, (dailyCounts.get(day) ?? 0) + 1);
    }

    const taskIds = new Set(tasks.map((task) => task._id));
    for (const run of runs) {
      if (run.succeeded && run.sessionId !== undefined && taskIds.has(run.sessionId)) {
        const day = new Date(run.finishedAt).toISOString().slice(0, 10);
        dailyCounts.set(day, (dailyCounts.get(day) ?? 0) + 1);
      }
    }

    return [...dailyCounts.entries()]
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date));
  },
});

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
    const [{ sessions: filteredSessions, tasks: filteredTasks }, prs] = await Promise.all([
      readImpactWork(ctx.db, repoIds, startTime),
      readEachApp(repoIds, (repoId) =>
        readRepoTaskPrs(ctx.db, repoId, startTime),
      ),
    ]);
    const prsByTaskId = groupByTask(prs);
    const userStats = new Map<
      Id<"users">,
      { tasksCompleted: number; prsCreated: number; sessionsWithPr: number }
    >();
    for (const task of filteredTasks) {
      if (!task.createdBy) continue;
      const cur = userStats.get(task.createdBy) ?? {
        tasksCompleted: 0,
        prsCreated: 0,
        sessionsWithPr: 0,
      };
      if (task.status === "done") cur.tasksCompleted++;
      cur.prsCreated += prsByTaskId.get(task._id)?.length ?? 0;
      userStats.set(task.createdBy, cur);
    }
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
