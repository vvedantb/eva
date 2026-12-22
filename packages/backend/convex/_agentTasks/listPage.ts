import { v } from "convex/values";
import type { Infer } from "convex/values";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import type { PaginationOptions, PaginationResult } from "convex/server";
import { mergedStream, stream } from "convex-helpers/server/stream";
import {
  QUICK_TASK_COUNT_CAP,
  QUICK_TASK_SORT_DIRS,
  QUICK_TASK_SORT_FIELDS,
  QUICK_TASK_TIME_RANGES,
  applyQuickTaskFilters,
  quickTaskMatches,
  type QuickTaskQueryFilters,
} from "@eva/shared";
import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import schema from "../schema";
import { authQuery, hasRepoAccess } from "../functions";
import { literalUnion } from "../_validators/enums";
import { LIST_LIMIT } from "../_shared/readLimits";
import { POINT_READ_LIMIT } from "../chatReads";
import {
  workRowValidator,
  enrichTasksWithLastRun,
  lastRunStarts,
} from "./queries";
import { taskRunFailure } from "./taskRunStatus";
import type { WorkSession } from "../_sessions/record";
import { asWorkSession, asWorkSessions } from "./workSessions";

const displayStatusValidator = literalUnion([
  "todo",
  "in_progress",
  "business_review",
  "code_review",
  "done",
  "cancelled",
]);
type DisplayStatus = Infer<typeof displayStatusValidator>;

const filterArgs = {
  repoIds: v.array(v.id("githubRepos")),
  status: displayStatusValidator,
  q: v.string(),
  user: v.string(),
  tags: v.array(v.string()),
  timeRange: literalUnion(QUICK_TASK_TIME_RANGES),
  sortField: literalUnion(QUICK_TASK_SORT_FIELDS),
  sortDir: literalUnion(QUICK_TASK_SORT_DIRS),
  now: v.number(),
};

const MAX_REPOS = 100;
const MAX_ROWS_READ = 2000;

const DESCRIPTION_PREVIEW_CHARS = 280;

const { description: _description, ...pageRowFields } =
  workRowValidator.fields;

const boardPageRowValidator = v.object({
  ...pageRowFields,
  descriptionPreview: v.optional(v.string()),
  hasFailedRun: v.boolean(),
});

type Task = WorkSession;
type ColumnArgs = QuickTaskQueryFilters & {
  repoIds: Id<"githubRepos">[];
  now: number;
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

function filterable(session: Task, lastRunStartedAt?: number) {
  return {
    ...session,
    status: session.workStatus,
    createdAt: session.createdAt ?? session._creationTime,
    updatedAt: session.updatedAt ?? session._creationTime,
    lastRunStartedAt,
  };
}

function shows(session: Task, args: ColumnArgs, now: number): boolean {
  return quickTaskMatches(filterable(session), { ...args, statuses: [args.status] }, now);
}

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
      ? "by_repo_project_workStatus_deleted_updatedAt"
      : "by_repo_project_workStatus_deleted_createdAt";
  const perRepo = repoIds.map((repoId) =>
    stream(ctx.db, schema)
      .query("sessions")
      .withIndex(index, (q) =>
        q
          .eq("repoId", repoId)
          .eq("projectId", undefined)
          .eq("workStatus", args.status)
          .eq("deletedAt", undefined),
      )
      .order(sort.order),
  );
  return mergedStream(perRepo, [sort.field]).filterWith(async (session) => {
    const work = asWorkSession(session);
    return work !== null && shows(work, args, now);
  });
}

async function readColumn(
  ctx: QueryCtx,
  repoIds: Id<"githubRepos">[],
  status: DisplayStatus,
): Promise<Task[]> {
  const perRepo = await Promise.all(
    repoIds.map((repoId) =>
      ctx.db
        .query("sessions")
        .withIndex("by_repo_project_workStatus_deleted_updatedAt", (q) =>
          q
            .eq("repoId", repoId)
            .eq("projectId", undefined)
            .eq("workStatus", status)
            .eq("deletedAt", undefined),
        )
        .order("desc")
        .take(LIST_LIMIT),
    ),
  );
  return asWorkSessions(perRepo.flat());
}

async function columnInMemory(
  ctx: QueryCtx,
  repoIds: Id<"githubRepos">[],
  args: ColumnArgs,
  opts: PaginationOptions,
  now: number,
): Promise<PaginationResult<Task>> {
  const candidates = await readColumn(ctx, repoIds, args.status);
  const starts =
    args.sortField === "lastRun"
      ? await lastRunStarts(ctx, candidates)
      : new Map<string, number>();
  const sorted = applyQuickTaskFilters(
    candidates.map((task) => ({
      task,
      ...filterable(task, starts.get(String(task._id))),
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

/** One page of a Board column: work sessions outside any project in one status, searched and filtered. */
export const listBoardPage = authQuery({
  args: { ...filterArgs, paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(boardPageRowValidator),
  handler: async (ctx, { paginationOpts, ...args }) => {
    const repoIds = await accessibleRepoIds(ctx, args.repoIds);
    if (repoIds.length === 0) {
      return { page: [], isDone: true, continueCursor: "" };
    }
    const now = args.now;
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
    const page = asWorkSessions(result.page);
    const [rows, failures] = await Promise.all([
      enrichTasksWithLastRun(ctx.db, ctx.userId, page),
      Promise.all(page.map((session) => taskRunFailure(ctx.db, session))),
    ]);
    return {
      ...result,
      page: rows.map(({ description, ...row }, i) => ({
        ...row,
        descriptionPreview: description?.slice(0, DESCRIPTION_PREVIEW_CHARS),
        hasFailedRun: failures[i] !== null,
      })),
    };
  },
});

/**
 * How many sessions a status column holds under the same search and filters as
 * `listBoardPage`, up to `QUICK_TASK_COUNT_CAP`: the column header shows
 * "99+" past it. It reads the column's filtered stream only until one task
 * past the cap, so a long column (Merged) costs ~100 reads, not every task.
 * A sparse filter stops at `MAX_ROWS_READ` rows read; then `capped` is true
 * and `count` is a lower bound.
 */
export const countBoard = authQuery({
  args: filterArgs,
  returns: v.object({ count: v.number(), capped: v.boolean() }),
  handler: async (ctx, args) => {
    const repoIds = await accessibleRepoIds(ctx, args.repoIds);
    if (repoIds.length === 0) return { count: 0, capped: false };
    const { page, isDone } = await columnStream(
      ctx,
      repoIds,
      args,
      { field: "updatedAt", order: "desc" },
      args.now,
    ).paginate({
      numItems: QUICK_TASK_COUNT_CAP + 1,
      cursor: null,
      maximumRowsRead: MAX_ROWS_READ,
    });
    if (page.length > QUICK_TASK_COUNT_CAP) {
      return { count: QUICK_TASK_COUNT_CAP, capped: true };
    }
    return { count: page.length, capped: !isDone };
  },
});
