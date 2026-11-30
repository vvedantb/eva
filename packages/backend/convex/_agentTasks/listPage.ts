import { v } from "convex/values";
import type { Infer } from "convex/values";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import type { PaginationOptions, PaginationResult } from "convex/server";
import { mergedStream, stream } from "convex-helpers/server/stream";
import {
  QUICK_TASK_SORT_DIRS,
  QUICK_TASK_SORT_FIELDS,
  QUICK_TASK_TIME_RANGES,
  applyQuickTaskFilters,
  quickTaskMatches,
  type QuickTaskQueryFilters,
} from "@eva/shared/quickTaskFilters";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import schema from "../schema";
import { authQuery, hasRepoAccess } from "../functions";
import { literalUnion } from "../_validators/enums";
import { LIST_LIMIT, WIDE_LIMIT } from "../_shared/readLimits";
import { POINT_READ_LIMIT } from "../chatReads";
import { agentTaskWithLastRunValidator, enrichTasksWithLastRun } from "./queries";

/** A status a quick-task column shows (every status but draft). */
const displayStatusValidator = literalUnion([
  "todo",
  "in_progress",
  "business_review",
  "code_review",
  "done",
  "cancelled",
]);
type DisplayStatus = Infer<typeof displayStatusValidator>;

/** The list filters a column query takes (`quickTaskQueryFilters`). */
const filterArgs = {
  repoIds: v.array(v.id("githubRepos")),
  status: displayStatusValidator,
  q: v.string(),
  user: v.string(),
  assignee: v.string(),
  tags: v.array(v.string()),
  timeRange: literalUnion(QUICK_TASK_TIME_RANGES),
  sortField: literalUnion(QUICK_TASK_SORT_FIELDS),
  sortDir: literalUnion(QUICK_TASK_SORT_DIRS),
};

/** "All apps" asks for every app the user sees; more than this is a bad request. */
const MAX_REPOS = 100;
/** Rows a page may scan before it ends early: a sparse filter cannot read the whole column. */
const MAX_ROWS_READ = 2000;
/** Tasks a count reads across every app before it says "at least". */
const COUNT_LIMIT = WIDE_LIMIT;

type Task = Doc<"agentTasks">;
type ColumnArgs = QuickTaskQueryFilters & {
  repoIds: Id<"githubRepos">[];
  status: DisplayStatus;
};

async function accessibleRepoIds(
  ctx: QueryCtx & { userId: Id<"users"> },
  repoIds: readonly Id<"githubRepos">[],
): Promise<Id<"githubRepos">[]> {
  const unique = [...new Set(repoIds)].slice(0, MAX_REPOS);
  const allowed = await Promise.all(
    unique.map((repoId) => hasRepoAccess(ctx.db, repoId, ctx.userId)),
  );
  return unique.filter((_, i) => allowed[i]);
}

function shows(task: Task, args: ColumnArgs, now: number): boolean {
  return (
    task.projectId === undefined &&
    quickTaskMatches(task, { ...args, statuses: [args.status] }, now)
  );
}

/**
 * Sorts an index can serve: updated and created, and status (one column has
 * one status, so it falls back to newest update first). A search or the other
 * sorts read the column into memory (`columnInMemory`).
 */
function indexedSort(
  args: ColumnArgs,
): { field: "updatedAt" | "createdAt"; order: "asc" | "desc" } | null {
  if (args.q.trim() !== "") return null;
  if (args.sortField === "status") return { field: "updatedAt", order: "desc" };
  if (args.sortField === "updated") return { field: "updatedAt", order: args.sortDir };
  if (args.sortField === "created") return { field: "createdAt", order: args.sortDir };
  return null;
}

function columnStream(
  ctx: QueryCtx,
  repoIds: Id<"githubRepos">[],
  args: ColumnArgs,
  sort: { field: "updatedAt" | "createdAt"; order: "asc" | "desc" },
  now: number,
) {
  const index =
    sort.field === "updatedAt"
      ? "by_repo_status_archived_and_updatedAt"
      : "by_repo_status_archived_and_createdAt";
  const perRepo = repoIds.map((repoId) =>
    stream(ctx.db, schema)
      .query("agentTasks")
      .withIndex(index, (q) =>
        q.eq("repoId", repoId).eq("status", args.status).eq("archivedAt", undefined),
      )
      .order(sort.order),
  );
  return mergedStream(perRepo, [sort.field]).filterWith(async (task) =>
    shows(task, args, now),
  );
}

/**
 * The newest `LIST_LIMIT` live tasks of the column in each app, newest update
 * first. The in-memory sorts and the search see only these.
 */
async function readColumn(
  ctx: QueryCtx,
  repoIds: Id<"githubRepos">[],
  status: DisplayStatus,
): Promise<Task[]> {
  const perRepo = await Promise.all(
    repoIds.map((repoId) =>
      ctx.db
        .query("agentTasks")
        .withIndex("by_repo_status_archived_and_updatedAt", (q) =>
          q.eq("repoId", repoId).eq("status", status).eq("archivedAt", undefined),
        )
        .order("desc")
        .take(LIST_LIMIT),
    ),
  );
  return perRepo.flat();
}

async function lastRunStarts(
  ctx: QueryCtx,
  tasks: readonly Task[],
): Promise<Map<string, number>> {
  const summaries = await Promise.all(
    tasks.map((task) =>
      ctx.db
        .query("agentTaskRunSummaries")
        .withIndex("by_task", (q) => q.eq("taskId", task._id))
        .order("desc")
        .first(),
    ),
  );
  const starts = new Map<string, number>();
  summaries.forEach((summary) => {
    if (summary?.lastRunStartedAt !== undefined) {
      starts.set(String(summary.taskId), summary.lastRunStartedAt);
    }
  });
  return starts;
}

/**
 * Title, priority and last-run sorts, and search: the column sorted in memory
 * with the list's own rules (`applyQuickTaskFilters`). The cursor is an
 * offset; with `endCursor` pinned by the client, pages still tile the list.
 */
async function columnInMemory(
  ctx: QueryCtx,
  repoIds: Id<"githubRepos">[],
  args: ColumnArgs,
  opts: PaginationOptions,
  now: number,
): Promise<PaginationResult<Task>> {
  const candidates = (await readColumn(ctx, repoIds, args.status)).filter(
    (task) => task.projectId === undefined,
  );
  const starts =
    args.sortField === "lastRun"
      ? await lastRunStarts(ctx, candidates)
      : new Map<string, number>();
  const sorted = applyQuickTaskFilters(
    candidates.map((task) => ({
      task,
      ...task,
      lastRunStartedAt: starts.get(String(task._id)),
    })),
    { ...args, statuses: [args.status] },
    now,
  ).map((row) => row.task);
  const start = opts.cursor === null ? 0 : Number(opts.cursor) || 0;
  const end =
    opts.endCursor !== undefined && opts.endCursor !== null
      ? Number(opts.endCursor) || start
      : start + opts.numItems;
  return {
    page: sorted.slice(start, end),
    isDone: end >= sorted.length,
    continueCursor: String(end),
  };
}

/**
 * One page of a quick-task status column across the given apps, with the
 * list's search, filters and sort applied on the server, enriched like
 * `getAllTasks` rows. "All apps" passes every app; the merge sorts across
 * them. A page holds at most `POINT_READ_LIMIT` tasks.
 */
export const listQuickTaskPage = authQuery({
  args: { ...filterArgs, paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(agentTaskWithLastRunValidator),
  handler: async (ctx, { paginationOpts, ...args }) => {
    const repoIds = await accessibleRepoIds(ctx, args.repoIds);
    if (repoIds.length === 0) {
      return { page: [], isDone: true, continueCursor: "" };
    }
    const now = Date.now();
    const opts = {
      ...paginationOpts,
      numItems: Math.min(paginationOpts.numItems, POINT_READ_LIMIT),
    };
    const sort = indexedSort(args);
    const result = sort
      ? await columnStream(ctx, repoIds, args, sort, now).paginate({
          ...opts,
          maximumRowsRead: opts.endCursor ? undefined : MAX_ROWS_READ,
        })
      : await columnInMemory(ctx, repoIds, args, opts, now);
    return {
      ...result,
      page: await enrichTasksWithLastRun(ctx.db, ctx.userId, result.page),
    };
  },
});

/**
 * How many tasks a status column holds under the same search and filters as
 * `listQuickTaskPage`. Reads at most `COUNT_LIMIT` tasks across the apps;
 * past that, `capped` is true and `count` is a lower bound.
 */
export const countQuickTasks = authQuery({
  args: filterArgs,
  returns: v.object({ count: v.number(), capped: v.boolean() }),
  handler: async (ctx, args) => {
    const repoIds = await accessibleRepoIds(ctx, args.repoIds);
    const now = Date.now();
    let count = 0;
    let read = 0;
    for (const repoId of repoIds) {
      const tasks = await ctx.db
        .query("agentTasks")
        .withIndex("by_repo_status_archived_and_updatedAt", (q) =>
          q.eq("repoId", repoId).eq("status", args.status).eq("archivedAt", undefined),
        )
        .order("desc")
        .take(COUNT_LIMIT - read + 1);
      const capped = read + tasks.length > COUNT_LIMIT;
      const counted = capped ? tasks.slice(0, COUNT_LIMIT - read) : tasks;
      count += counted.filter((task) => shows(task, args, now)).length;
      read += counted.length;
      if (capped) return { count, capped: true };
    }
    return { count, capped: false };
  },
});
