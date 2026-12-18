import { v } from "convex/values";
import { internalMutation, type DatabaseReader } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { accessibleRepoIds, authQuery, hasRepoAccess } from "./functions";
import {
  buildTaskProjectIdLookup,
  resolveLogProjectId,
} from "./_logs/resolveProjectId";
import { insertLog, readResultEvent } from "./_logs/resultEvents";
import { logUsageFields } from "./_validators/tableFields";
import { pagedReader, readAllPages, READ_PAGE_SIZE } from "./_shared/readLimits";

function readLogsByEntity(
  db: DatabaseReader,
  repoId: Id<"githubRepos">,
  entityId: string,
  order: "asc" | "desc",
) {
  return readAllPages((cursor) =>
    pagedReader(db)
      .query("logs")
      .withIndex("by_repo_and_entity", (q) =>
        q.eq("repoId", repoId).eq("entityId", entityId),
      )
      .order(order)
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
}

function readLogsByRepoSince(
  db: DatabaseReader,
  repoId: Id<"githubRepos">,
  startTime: number | undefined,
) {
  return readAllPages((cursor) =>
    pagedReader(db)
      .query("logs")
      .withIndex("by_repo_and_created", (q) => {
        const base = q.eq("repoId", repoId);
        return startTime !== undefined ? base.gte("createdAt", startTime) : base;
      })
      .order("desc")
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
}

function usageOf(entry: Doc<"logs">) {
  return {
    costUsd: entry.costUsd,
    model: entry.model,
    provider: entry.provider,
    inputTokens: entry.inputTokens,
    outputTokens: entry.outputTokens,
    cacheReadTokens: entry.cacheReadTokens,
    cacheCreationTokens: entry.cacheCreationTokens,
    durationMs: entry.durationMs,
    contextWindow: entry.contextWindow,
  };
}

function toLogDto(entry: Doc<"logs">, projectId: Id<"projects"> | undefined) {
  return {
    _id: entry._id,
    entityType: entry.entityType,
    entityId: entry.entityId,
    entityTitle: entry.entityTitle,
    projectId,
    createdAt: entry.createdAt,
    ...usageOf(entry),
  };
}

const logDtoValidator = v.object({
  _id: v.id("logs"),
  entityType: v.string(),
  entityId: v.string(),
  entityTitle: v.string(),
  projectId: v.optional(v.id("projects")),
  createdAt: v.number(),
  ...logUsageFields,
});

const logWithEventValidator = v.object({
  ...logDtoValidator.fields,
  rawResultEvent: v.optional(v.string()),
});

function withResultEvents(
  db: DatabaseReader,
  entries: Array<{ entry: Doc<"logs">; projectId: Id<"projects"> | undefined }>,
) {
  return Promise.all(
    entries.map(async ({ entry, projectId }) => ({
      ...toLogDto(entry, projectId),
      rawResultEvent: await readResultEvent(db, entry),
    })),
  );
}

/** Inserts a new log entry for a repo entity (internal use only). */
export const log = internalMutation({
  args: {
    entityType: v.string(),
    entityId: v.string(),
    entityTitle: v.string(),
    rawResultEvent: v.optional(v.string()),
    repoId: v.id("githubRepos"),
    projectId: v.optional(v.id("projects")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await insertLog(ctx.db, args);
    return null;
  },
});

/** Gets all log entries for a specific entity (task, session, etc.). */
export const getByEntityId = authQuery({
  args: {
    repoId: v.id("githubRepos"),
    entityId: v.string(),
  },
  returns: v.array(logWithEventValidator),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) {
      return [];
    }

    const logs = await readLogsByEntity(
      ctx.db,
      args.repoId,
      args.entityId,
      "desc",
    );

    return withResultEvents(
      ctx.db,
      logs.map((entry) => ({ entry, projectId: entry.projectId })),
    );
  },
});

/** Gets all log entries that belong to a project. Covers project chats and
 *  any project-scoped tasks (quickTask, task-chat) tagged with this
 *  projectId, so callers can aggregate the project's full usage. */
export const getByProjectId = authQuery({
  args: {
    repoId: v.id("githubRepos"),
    projectId: v.id("projects"),
  },
  returns: v.array(logWithEventValidator),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) {
      return [];
    }
    const project = await ctx.db.get(args.projectId);
    if (!project || project.repoId !== args.repoId) {
      return [];
    }

    const [tagged, tasks] = await Promise.all([
      readAllPages((cursor) =>
        pagedReader(ctx.db)
          .query("logs")
          .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
          .order("desc")
          .paginate({ cursor, numItems: READ_PAGE_SIZE }),
      ),
      readAllPages((cursor) =>
        pagedReader(ctx.db)
          .query("agentTasks")
          .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
          .paginate({ cursor, numItems: READ_PAGE_SIZE }),
      ),
    ]);

    const seenIds = new Set(tagged.map((entry) => String(entry._id)));
    const untagged: Doc<"logs">[] = [];
    const logsByTask = await Promise.all(
      tasks.map((task) =>
        readLogsByEntity(ctx.db, args.repoId, String(task._id), "asc"),
      ),
    );

    for (const taskLogs of logsByTask) {
      for (const entry of taskLogs) {
        if (entry.projectId !== undefined) continue;
        const id = String(entry._id);
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        untagged.push(entry);
      }
    }

    const combined = [...tagged, ...untagged];
    const projectByTaskId = await buildTaskProjectIdLookup(ctx, combined);

    const resolved = combined
      .filter(
        (entry) =>
          resolveLogProjectId(ctx, entry, projectByTaskId) === args.projectId,
      )
      .sort((a, b) => b.createdAt - a.createdAt);

    return withResultEvents(
      ctx.db,
      resolved.map((entry) => ({ entry, projectId: args.projectId })),
    );
  },
});

async function readLogsByReposSince(
  db: DatabaseReader,
  userId: Id<"users">,
  repoIds: ReadonlyArray<Id<"githubRepos">>,
  startTime: number | undefined,
) {
  const allowed = await accessibleRepoIds(db, repoIds, userId);
  const perRepo = await Promise.all(
    allowed.map((repoId) => readLogsByRepoSince(db, repoId, startTime)),
  );
  return perRepo.flat().sort((a, b) => b.createdAt - a.createdAt);
}

/** Log entries for one or more repos, newest first, with the title of each
 *  project they belong to so the Runs tab can group them in one query. */
export const list = authQuery({
  args: {
    repoIds: v.array(v.id("githubRepos")),
    startTime: v.optional(v.number()),
  },
  returns: v.object({
    logs: v.array(logDtoValidator),
    projects: v.array(v.object({ _id: v.id("projects"), title: v.string() })),
  }),
  handler: async (ctx, args) => {
    const all = await readLogsByReposSince(
      ctx.db,
      ctx.userId,
      args.repoIds,
      args.startTime,
    );

    const projectByTaskId = await buildTaskProjectIdLookup(ctx, all);
    const logs = all.map((entry) =>
      toLogDto(entry, resolveLogProjectId(ctx, entry, projectByTaskId)),
    );

    const projectIds = new Set<Id<"projects">>();
    for (const log of logs) {
      if (log.projectId !== undefined) projectIds.add(log.projectId);
    }
    const projects = await Promise.all(
      [...projectIds].map((projectId) => ctx.db.get(projectId)),
    );

    return {
      logs,
      projects: projects.flatMap((project) =>
        project ? [{ _id: project._id, title: project.title }] : [],
      ),
    };
  },
});
