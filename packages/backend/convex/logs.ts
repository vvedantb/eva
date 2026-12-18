import { v } from "convex/values";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { mergedStream, stream } from "convex-helpers/server/stream";
import schema from "./schema";
import { groupRuns, logTotals } from "@eva/shared/usageLogs";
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

const MAX_PAGE_ITEMS = 100;
const MAX_ROWS_READ = 2000;

const usageTotalsValidator = {
  costUsd: v.number(),
  completions: v.number(),
};

/**
 * The Stats Runs sidebar for the picked apps and range: the period's totals,
 * then one entry per project and one per type for runs outside a project,
 * each spend-desc. Reads only the small usage columns of each row.
 */
export const runGroups = authQuery({
  args: {
    repoIds: v.array(v.id("githubRepos")),
    startTime: v.optional(v.number()),
  },
  returns: v.object({
    totals: v.object({
      ...usageTotalsValidator,
      durationMs: v.number(),
      inputTokens: v.number(),
      outputTokens: v.number(),
    }),
    projects: v.array(
      v.object({
        projectId: v.id("projects"),
        title: v.string(),
        ...usageTotalsValidator,
      }),
    ),
    types: v.array(v.object({ entityType: v.string(), ...usageTotalsValidator })),
  }),
  handler: async (ctx, args) => {
    const repoIds = await accessibleRepoIds(ctx.db, args.repoIds, ctx.userId);
    const perRepo = await Promise.all(
      repoIds.map((repoId) => readLogsByRepoSince(ctx.db, repoId, args.startTime)),
    );
    const rows = perRepo.flat();
    const totals = logTotals(rows);
    const { projects, other } = groupRuns(rows, (projectId) => projectId);
    const projectRows = await Promise.all(
      projects.map(async (group) => {
        const projectId = ctx.db.normalizeId("projects", group.key);
        if (projectId === null) return [];
        const project = await ctx.db.get(projectId);
        return [
          {
            projectId,
            title: project?.title ?? "Deleted project",
            costUsd: group.total,
            completions: group.logs.length,
          },
        ];
      }),
    );
    return {
      totals: {
        costUsd: totals.totalCost,
        completions: rows.length,
        durationMs: totals.totalDuration,
        inputTokens: totals.totalInput,
        outputTokens: totals.totalOutput,
      },
      projects: projectRows.flat(),
      types: other.map((group) => ({
        entityType: group.key,
        costUsd: group.total,
        completions: group.logs.length,
      })),
    };
  },
});

export const runGroupValidator = v.union(
  v.object({ kind: v.literal("project"), projectId: v.id("projects") }),
  v.object({ kind: v.literal("type"), entityType: v.string() }),
);

/**
 * One Runs group's completions, newest first, a page at a time. Search
 * matches the run title on the server, so it covers pages not loaded yet.
 */
export const runsPage = authQuery({
  args: {
    repoIds: v.array(v.id("githubRepos")),
    startTime: v.optional(v.number()),
    group: runGroupValidator,
    search: v.string(),
    paginationOpts: paginationOptsValidator,
  },
  returns: paginationResultValidator(logDtoValidator),
  handler: async (ctx, { paginationOpts, ...args }) => {
    const empty = { page: [], isDone: true, continueCursor: "" };
    const repoIds = await accessibleRepoIds(ctx.db, args.repoIds, ctx.userId);
    const since = args.startTime ?? 0;
    const { group } = args;
    const sources =
      group.kind === "project"
        ? await projectSource(ctx.db, repoIds, group.projectId, since)
        : repoIds.map((repoId) =>
            stream(ctx.db, schema)
              .query("logs")
              .withIndex("by_repo_project_type_and_created", (q) =>
                q
                  .eq("repoId", repoId)
                  .eq("projectId", undefined)
                  .eq("entityType", group.entityType)
                  .gte("createdAt", since),
              )
              .order("desc"),
          );
    if (sources.length === 0) return empty;
    const needle = args.search.trim().toLowerCase();
    const merged = mergedStream(sources, ["createdAt"]);
    const runs = needle
      ? merged.filterWith(async (entry) =>
          entry.entityTitle.toLowerCase().includes(needle),
        )
      : merged;
    const result = await runs.paginate({
      ...paginationOpts,
      numItems: Math.min(paginationOpts.numItems, MAX_PAGE_ITEMS),
      maximumRowsRead: paginationOpts.endCursor ? undefined : MAX_ROWS_READ,
    });
    return {
      ...result,
      page: result.page.map((entry) => toLogDto(entry, entry.projectId)),
    };
  },
});

async function projectSource(
  db: DatabaseReader,
  repoIds: Id<"githubRepos">[],
  projectId: Id<"projects">,
  since: number,
) {
  const project = await db.get(projectId);
  if (!project || !repoIds.includes(project.repoId)) return [];
  return [
    stream(db, schema)
      .query("logs")
      .withIndex("by_project", (q) =>
        q.eq("projectId", projectId).gte("createdAt", since),
      )
      .order("desc"),
  ];
}
