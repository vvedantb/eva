import { v } from "convex/values";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import type { PaginationOptions, PaginationResult } from "convex/server";
import { mergedStream, stream } from "convex-helpers/server/stream";
import {
  BOARD_COLUMNS,
  QUICK_TASK_COUNT_CAP,
  QUICK_TASK_SORT_DIRS,
  QUICK_TASK_SORT_FIELDS,
  QUICK_TASK_TIME_RANGES,
  applyQuickTaskFilters,
  quickTaskMatches,
  type BoardColumn,
  type QuickTaskQueryFilters,
} from "@eva/shared";
import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import schema from "../schema";
import { scopedListQuery, isPrivateToSomeoneElse } from "../functions";
import { literalUnion } from "../_validators/enums";
import { LIST_LIMIT } from "../_shared/readLimits";
import { POINT_READ_LIMIT } from "../chatReads";
import {
  workRowValidator,
  enrichTasksWithLastRun,
  lastRunStarts,
} from "./queries";
import { taskRunFailure } from "./taskRunStatus";
import { boardCounts } from "./boardCounts";
import { asWorkSession, asWorkSessions, type WorkSession } from "../_sessions/record";

const columnValidator = literalUnion(BOARD_COLUMNS);
type StoredColumn = Exclude<BoardColumn, "in_review">;

const filterArgs = {
  repoIds: v.array(v.id("githubRepos")),
  column: columnValidator,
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
  column: BoardColumn;
  viewerId: Id<"users">;
};

async function accessibleRepoIds(
  ctx: { canAccessRepo: (repoId: Id<"githubRepos">) => Promise<boolean> },
  repoIds: readonly Id<"githubRepos">[],
): Promise<Id<"githubRepos">[]> {
  const unique = [...new Set(repoIds)].slice(0, MAX_REPOS);
  const allowed = await Promise.all(unique.map(ctx.canAccessRepo));
  return unique.filter((_, i) => allowed[i]);
}

function filterable(session: Task, lastRunStartedAt?: number) {
  return {
    ...session,
    createdAt: session.createdAt ?? session._creationTime,
    updatedAt: session.updatedAt ?? session._creationTime,
    lastRunStartedAt,
  };
}

function onViewersBoard(session: Task, args: ColumnArgs): boolean {
  return session.computerId === undefined || (args.column === "done" && !isPrivateToSomeoneElse(session, args.viewerId));
}

function shows(session: Task, args: ColumnArgs, now: number): boolean {
  if (!onViewersBoard(session, args)) return false;
  return quickTaskMatches(filterable(session), { ...args, statuses: [args.column] }, now);
}

function indexedSort(
  args: ColumnArgs,
): { field: "updatedAt" | "createdAt"; order: "asc" | "desc" } | null {
  if (args.column === "in_review" || args.q.trim() !== "") return null;
  if (args.sortField === "status") return { field: "updatedAt", order: "desc" };
  if (args.sortField === "updated") return { field: "updatedAt", order: args.sortDir };
  if (args.sortField === "created") return { field: "createdAt", order: args.sortDir };
  return null;
}

function columnStream(
  ctx: QueryCtx,
  repoIds: Id<"githubRepos">[],
  args: ColumnArgs,
  column: StoredColumn,
  sort: { field: "updatedAt" | "createdAt"; order: "asc" | "desc" },
  now: number,
) {
  const index =
    sort.field === "updatedAt"
      ? "by_repo_project_workStatus_deleted_personal_updatedAt"
      : "by_repo_project_workStatus_deleted_personal_createdAt";
  const streams = repoIds.map((repoId) =>
    stream(ctx.db, schema)
      .query("sessions")
      .withIndex(index, (q) =>
        q
          .eq("repoId", repoId)
          .eq("projectId", undefined)
          .eq("workStatus", column)
          .eq("deletedAt", undefined)
          .eq("personal", undefined),
      )
      .order(sort.order),
  );
  return mergedStream(streams, [sort.field]).filterWith(async (session) => {
    const work = asWorkSession(session);
    return work !== null && shows(work, args, now);
  });
}

async function readColumn(
  ctx: QueryCtx,
  repoIds: Id<"githubRepos">[],
  column: StoredColumn,
): Promise<Task[]> {
  const perRepo = await Promise.all(
    repoIds.map((repoId) =>
      ctx.db
        .query("sessions")
        .withIndex("by_repo_project_workStatus_deleted_personal_updatedAt", (q) =>
          q
            .eq("repoId", repoId)
            .eq("projectId", undefined)
            .eq("workStatus", column)
            .eq("deletedAt", undefined)
            .eq("personal", undefined),
        )
        .order("desc")
        .take(LIST_LIMIT),
    ),
  );
  return asWorkSessions(perRepo.flat());
}

async function readInReview(
  ctx: QueryCtx,
  repoIds: Id<"githubRepos">[],
  args: ColumnArgs,
): Promise<Task[]> {
  const perRepo = await Promise.all(
    repoIds.map((repoId) =>
      ctx.db
        .query("sessions")
        .withIndex("by_repo_project_deleted_review", (q) =>
          q
            .eq("repoId", repoId)
            .eq("projectId", undefined)
            .eq("deletedAt", undefined)
            .gt("review.askedAt", 0),
        )
        .take(LIST_LIMIT),
    ),
  );
  return asWorkSessions(perRepo.flat())
    .filter((session) => session.personal === undefined && shows(session, args, args.now))
    .sort((a, b) => (a.review?.askedAt ?? 0) - (b.review?.askedAt ?? 0));
}

function pageOf(rows: Task[], opts: PaginationOptions, numItems: number): PaginationResult<Task> {
  const start = opts.cursor === null ? 0 : Number(opts.cursor) || 0;
  const end =
    opts.endCursor !== undefined && opts.endCursor !== null
      ? Number(opts.endCursor) || start
      : start + numItems;
  return {
    page: rows.slice(start, end),
    isDone: end >= rows.length,
    continueCursor: String(end),
  };
}

async function columnInMemory(
  ctx: QueryCtx,
  repoIds: Id<"githubRepos">[],
  args: ColumnArgs,
  column: StoredColumn,
  opts: PaginationOptions,
  now: number,
): Promise<PaginationResult<Task>> {
  const candidates = (await readColumn(ctx, repoIds, column)).filter((task) => onViewersBoard(task, args));
  const starts =
    args.sortField === "lastRun"
      ? await lastRunStarts(ctx.db, candidates)
      : new Map<string, number>();
  const sorted = applyQuickTaskFilters(
    candidates.map((task) => ({
      task,
      ...filterable(task, starts.get(String(task._id))),
    })),
    { ...args, statuses: [args.column] },
    now,
  ).map((row) => row.task);
  return pageOf(sorted, opts, opts.numItems);
}

async function readBoardPage(
  ctx: QueryCtx,
  repoIds: Id<"githubRepos">[],
  args: ColumnArgs,
  opts: PaginationOptions,
): Promise<PaginationResult<Task>> {
  if (args.column === "in_review") {
    return pageOf(await readInReview(ctx, repoIds, args), opts, POINT_READ_LIMIT);
  }
  const sort = indexedSort(args);
  if (!sort) return await columnInMemory(ctx, repoIds, args, args.column, opts, args.now);
  const result = await columnStream(ctx, repoIds, args, args.column, sort, args.now).paginate({
    ...opts,
    maximumRowsRead: opts.endCursor ? undefined : MAX_ROWS_READ,
  });
  return { ...result, page: asWorkSessions(result.page) };
}

/**
 * One page of a Board column: the team's work sessions outside any project,
 * searched and filtered. Personal sessions (`isSomeoneElsesPersonal`) stay out, and a chat on a computer shows as `onViewersBoard` says. In Review comes as one large page, longest wait first, so its
 * per-person groups are whole.
 */
export const listBoardPage = scopedListQuery({
  args: { ...filterArgs, paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(boardPageRowValidator),
  handler: async (ctx, { paginationOpts, ...filters }) => {
    const args = { ...filters, viewerId: ctx.userId };
    const repoIds = await accessibleRepoIds(ctx, args.repoIds);
    if (repoIds.length === 0) {
      return { page: [], isDone: true, continueCursor: "" };
    }
    const opts = {
      ...paginationOpts,
      numItems: Math.min(paginationOpts.numItems, POINT_READ_LIMIT),
    };
    const result = await readBoardPage(ctx, repoIds, args, opts);
    const page = result.page;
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

/** Shared totals can prove the cap. Filters and unresolved private counts use the viewer's live rows. */
export const countBoard = scopedListQuery({
  args: filterArgs,
  returns: v.object({ count: v.number(), capped: v.boolean() }),
  handler: async (ctx, filters) => {
    const args = { ...filters, viewerId: ctx.userId };
    const repoIds = await accessibleRepoIds(ctx, args.repoIds);
    if (repoIds.length === 0) return { count: 0, capped: false };
    if (args.column === "in_review") {
      const { length } = await readInReview(ctx, repoIds, args);
      return { count: Math.min(length, QUICK_TASK_COUNT_CAP), capped: length > QUICK_TASK_COUNT_CAP };
    }
    if (ctx.person && !args.q.trim() && args.user === "all" && args.tags.length === 0 && args.timeRange === "all") {
      const column = args.column;
      const counts = await Promise.all(repoIds.map(repoId => boardCounts(ctx.db, repoId)));
      const shared = counts.reduce((sum, row) => sum + (row?.[column] ?? 0), 0);
      if (shared > QUICK_TASK_COUNT_CAP) return { count: QUICK_TASK_COUNT_CAP, capped: true };
      const complete = counts.every(row => row && (column !== "done" || row.computerDone === 0));
      if (complete) return { count: shared, capped: false };
    }
    const { page, isDone } = await columnStream(
      ctx,
      repoIds,
      args,
      args.column,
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
