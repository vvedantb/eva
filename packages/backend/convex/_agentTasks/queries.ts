import { v } from "convex/values";
import { quickTaskMatchesSearch } from "@eva/shared";
import type { Infer } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { internalQuery } from "../_generated/server";
import {
  NON_DRAFT_TASK_STATUSES,
  OPEN_TASK_STATUSES,
} from "../validators";
import {
  authQuery,
  hasRepoAccess,
  hasTaskAccess,
  isTaskVisibleTo,
  listProjectTaskRows,
} from "../functions";
import { workSessionValidator } from "./helpers";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { sessionStatusValidator } from "../_validators/enums";
import { resolveStorageEntries } from "../_chat/storageUrls";
import {
  chatTurnFlagsForRepos,
  chatTurnFlagsForSessions,
} from "../_chat/turnProjection";
import {
  POINT_READ_LIMIT,
  hasUnreadByPointRead,
  unreadLookupForRepo,
} from "../chatReads";
import { loadProjectTaskFacts } from "../_projects/taskTable";
import { projectTaskFactsValidator } from "../_validators/projectTasks";
import { isLiveSandboxStatus } from "../_sessions/ownedSession";
import { loadWorkSession, type WorkSession } from "../_sessions/record";
import { asWorkSession, asWorkSessions } from "./workSessions";

/** A work session as the Board and project lists show it. */
export const workRowValidator = v.object({
  ...workSessionValidator.fields,
  lastRunStartedAt: v.optional(v.number()),
  isExecuting: v.boolean(),
  sandboxStatus: v.optional(sessionStatusValidator),
  hasUnread: v.boolean(),
  isAwaitingAnswer: v.boolean(),
  locked: v.optional(v.boolean()),
  facts: v.optional(projectTaskFactsValidator),
});

type WorkRow = Infer<typeof workRowValidator>;

function lockedWorkRow(session: WorkSession): WorkRow {
  return {
    _id: session._id,
    _creationTime: session._creationTime,
    repoId: session.repoId,
    userId: session.userId,
    title: "",
    status: "closed",
    workStatus: session.workStatus,
    projectId: session.projectId,
    numId: session.numId,
    prState: session.prState,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    createdBy: session.createdBy,
    isExecuting: false,
    hasUnread: false,
    isAwaitingAnswer: false,
    locked: true,
  };
}

async function pointReadLookups(
  db: QueryCtx["db"],
  userId: Id<"users">,
  sessions: ReadonlyArray<WorkSession>,
) {
  const [summaries, flags] = await Promise.all([
    Promise.all(
      sessions.map((session) =>
        db
          .query("agentTaskRunSummaries")
          .withIndex("by_session", (q) => q.eq("sessionId", session._id))
          .first(),
      ),
    ),
    chatTurnFlagsForSessions(db, sessions.map((session) => session._id)),
  ]);
  const lastRuns = new Map<string, number>();
  sessions.forEach((session, i) => {
    const at = summaries[i]?.lastRunStartedAt;
    if (at !== undefined) lastRuns.set(String(session._id), at);
  });
  return {
    lastRuns,
    flags,
    hasUnread: (session: WorkSession) => hasUnreadByPointRead(db, userId, session),
  };
}

async function repoWideLookups(
  db: QueryCtx["db"],
  userId: Id<"users">,
  repoIds: ReadonlyArray<Id<"githubRepos">>,
) {
  const [unreadByRepo, summaryGroups, flags] = await Promise.all([
    Promise.all(
      repoIds.map((repoId) => unreadLookupForRepo(db, userId, repoId)),
    ),
    Promise.all(
      repoIds.map((repoId) =>
        readAllPages((cursor) =>
          pagedReader(db)
            .query("agentTaskRunSummaries")
            .withIndex("by_repo", (q) => q.eq("repoId", repoId))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        ),
      ),
    ),
    chatTurnFlagsForRepos(db, repoIds),
  ]);
  const unreadLookups = new Map(
    repoIds.map((repoId, i) => [String(repoId), unreadByRepo[i]]),
  );
  const lastRuns = new Map<string, number>();
  for (const summary of summaryGroups.flat()) {
    if (summary.sessionId !== undefined && summary.lastRunStartedAt !== undefined) {
      lastRuns.set(String(summary.sessionId), summary.lastRunStartedAt);
    }
  }
  return {
    lastRuns,
    flags,
    hasUnread: async (session: WorkSession) => {
      const unreadLookup = unreadLookups.get(String(session.repoId));
      return unreadLookup ? await unreadLookup(session) : false;
    },
  };
}

/**
 * The list fields of work sessions: last run, running and waiting flags, live
 * sandbox and unread. Short lists read per session; long ones read per repo.
 */
export async function enrichTasksWithLastRun(
  db: QueryCtx["db"],
  userId: Id<"users">,
  sessions: Array<WorkSession>,
  pointReads = sessions.length <= POINT_READ_LIMIT,
): Promise<WorkRow[]> {
  const { lastRuns, flags, hasUnread } = pointReads
    ? await pointReadLookups(db, userId, sessions)
    : await repoWideLookups(db, userId, [...new Set(sessions.map((session) => session.repoId))]);
  return Promise.all(
    sessions.map(async (session) => ({
      ...session,
      sandboxStatus: isLiveSandboxStatus(session.status) ? session.status : undefined,
      lastRunStartedAt: lastRuns.get(String(session._id)),
      isExecuting: flags.openIds.has(String(session._id)),
      hasUnread: await hasUnread(session),
      isAwaitingAnswer: flags.awaitingAnswerIds.has(String(session._id)),
    })),
  );
}

function createdAtOf(session: WorkSession): number {
  return session.createdAt ?? session._creationTime;
}

export const listByProject = authQuery({
  args: { projectId: v.id("projects"), archived: v.optional(v.boolean()) },
  returns: v.array(workRowValidator),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project || !(await hasRepoAccess(ctx.db, project.repoId, ctx.userId)))
      return [];
    const listed = await listProjectTaskRows(ctx.db, args.projectId, ctx.userId, args.archived === true);
    if (!listed.length) return [];
    const rows = listed.sort((a, b) => createdAtOf(a.session) - createdAtOf(b.session));
    const accessible = rows.filter((row) => row.canAccess).map((row) => row.session);
    const [loaded, enriched] = await Promise.all([
      args.archived ? null : loadProjectTaskFacts(ctx.db, project, rows.map((row) => row.session)),
      enrichTasksWithLastRun(ctx.db, ctx.userId, accessible, true),
    ]);
    const withFacts = (row: WorkRow): WorkRow => {
      const facts = loaded?.byId.get(String(row._id));
      return facts ? { ...row, facts } : row;
    };
    const enrichedById = new Map(enriched.map((row) => [String(row._id), row]));
    return rows.flatMap<WorkRow>(({ session, canAccess }) => {
      if (!canAccess) return [withFacts(lockedWorkRow(session))];
      const row = enrichedById.get(String(session._id));
      return row ? [withFacts(row)] : [];
    });
  },
});

/**
 * Reads one piece of work, null when missing or not allowed. A deleted one
 * still returns (`deletedAt` set): its page opens read-only.
 */
export const getWork = authQuery({
  args: { id: v.id("sessions") },
  returns: v.union(workSessionValidator, v.null()),
  handler: async (ctx, args) => {
    const session = await loadWorkSession(ctx.db, args.id);
    if (!session || !(await hasTaskAccess(ctx.db, session, ctx.userId))) return null;
    return session;
  },
});

/**
 * Where an old task number opens now: its session's number and, for a
 * project session, its project's number. Old `/projects/P/<task number>`
 * and `/quick-tasks/<task number>` links redirect through it for good. Null
 * when no session holds that number or the user cannot open it.
 */
export const legacyTaskPage = authQuery({
  args: { repoId: v.id("githubRepos"), taskNumber: v.number() },
  returns: v.union(
    v.object({
      sessionNumId: v.number(),
      projectNumId: v.optional(v.number()),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return null;
    const row = await ctx.db
      .query("sessions")
      .withIndex("by_repo_and_legacy_task_number", (q) =>
        q.eq("repoId", args.repoId).eq("legacyTaskNumber", args.taskNumber),
      )
      .first();
    const session = row ? asWorkSession(row) : null;
    if (session?.numId === undefined || !isTaskVisibleTo(session, ctx.userId)) return null;
    const project =
      session.projectId === undefined ? null : await ctx.db.get(session.projectId);
    return {
      sessionNumId: session.numId,
      ...(project?.numId !== undefined ? { projectNumId: project.numId } : {}),
    };
  },
});

export const listAttachments = authQuery({
  args: { sessionId: v.id("sessions") },
  returns: v.array(
    v.object({
      storageId: v.id("_storage"),
      url: v.union(v.string(), v.null()),
      contentType: v.union(v.string(), v.null()),
    }),
  ),
  handler: async (ctx, args) => {
    const session = await loadWorkSession(ctx.db, args.sessionId);
    if (!session || !(await hasTaskAccess(ctx.db, session, ctx.userId))) return [];
    const entries = await resolveStorageEntries(
      (id) => ctx.storage.getUrl(id),
      (id) => ctx.db.system.get("_storage", id),
      session.attachmentStorageIds,
    );
    return entries.map((entry) => ({
      storageId: entry.id,
      url: entry.url,
      contentType: entry.contentType,
    }));
  },
});

/** A repo's work sessions outside any project, live or deleted, Drafts left out. */
async function listBoardSessions(
  ctx: QueryCtx,
  repoId: Id<"githubRepos">,
  deleted: boolean,
): Promise<WorkSession[]> {
  const perStatus = await Promise.all(
    NON_DRAFT_TASK_STATUSES.map((status) =>
      readAllPages((cursor) =>
        pagedReader(ctx.db)
          .query("sessions")
          .withIndex("by_repo_project_workStatus_deleted_updatedAt", (q) => {
            const inStatus = q
              .eq("repoId", repoId)
              .eq("projectId", undefined)
              .eq("workStatus", status);
            return deleted
              ? inStatus.gte("deletedAt", 0)
              : inStatus.eq("deletedAt", undefined);
          })
          .paginate({ cursor, numItems: READ_PAGE_SIZE }),
      ),
    ),
  );
  return asWorkSessions(perStatus.flat());
}

export const listWork = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(workRowValidator),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return [];
    const sessions = await listBoardSessions(ctx, args.repoId, false);
    sessions.sort((a, b) => createdAtOf(a) - createdAtOf(b));
    return enrichTasksWithLastRun(ctx.db, ctx.userId, sessions);
  },
});

export async function lastRunStarts(
  ctx: QueryCtx,
  sessions: readonly WorkSession[],
): Promise<Map<string, number>> {
  const summaries = await Promise.all(
    sessions.map((session) =>
      ctx.db
        .query("agentTaskRunSummaries")
        .withIndex("by_session", (q) => q.eq("sessionId", session._id))
        .first(),
    ),
  );
  const starts = new Map<string, number>();
  sessions.forEach((session, i) => {
    const at = summaries[i]?.lastRunStartedAt;
    if (at !== undefined) starts.set(String(session._id), at);
  });
  return starts;
}

const navFields = workRowValidator.fields;

const boardNavRowValidator = v.object({
  _id: navFields._id,
  numId: navFields.numId,
  title: navFields.title,
  workStatus: navFields.workStatus,
  priority: navFields.priority,
  tags: navFields.tags,
  createdBy: navFields.createdBy,
  createdAt: navFields.createdAt,
  updatedAt: navFields.updatedAt,
  lastRunStartedAt: navFields.lastRunStartedAt,
  matchesSearch: v.boolean(),
});

export const listBoardNav = authQuery({
  args: { repoId: v.id("githubRepos"), q: v.string(), withLastRun: v.boolean() },
  returns: v.array(boardNavRowValidator),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return [];
    const sessions = await listBoardSessions(ctx, args.repoId, false);
    sessions.sort((a, b) => createdAtOf(a) - createdAtOf(b));
    const starts = args.withLastRun
      ? await lastRunStarts(ctx, sessions)
      : new Map<string, number>();
    return sessions.map((session) => ({
      _id: session._id,
      numId: session.numId,
      title: session.title,
      workStatus: session.workStatus,
      priority: session.priority,
      tags: session.tags,
      createdBy: session.createdBy,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      lastRunStartedAt: starts.get(String(session._id)),
      matchesSearch: quickTaskMatchesSearch(session, args.q),
    }));
  },
});

export const listDeletedWork = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(workRowValidator),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return [];
    const sessions = await listBoardSessions(ctx, args.repoId, true);
    sessions.sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
    return enrichTasksWithLastRun(ctx.db, ctx.userId, sessions);
  },
});

const OPEN_TITLE_LIMIT = 150;

export const listOpenTitles = internalQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(
    v.object({
      _id: v.id("sessions"),
      numId: v.optional(v.number()),
      title: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const perStatus = await Promise.all(
      OPEN_TASK_STATUSES.map((status) =>
        ctx.db
          .query("sessions")
          .withIndex("by_repo_workStatus_deleted_creator", (q) =>
            q
              .eq("repoId", args.repoId)
              .eq("workStatus", status)
              .eq("deletedAt", undefined),
          )
          .take(OPEN_TITLE_LIMIT),
      ),
    );
    return perStatus
      .flat()
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
      .slice(0, OPEN_TITLE_LIMIT)
      .map((session) => ({
        _id: session._id,
        numId: session.numId,
        title: session.title,
      }));
  },
});
