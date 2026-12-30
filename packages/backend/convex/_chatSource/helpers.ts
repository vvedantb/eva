import { v, type Infer } from "convex/values";
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import type { DatabaseWriter, QueryCtx } from "../_generated/server";
import { projectSources, rememberSource } from "./projectSessions";
import {
  hasRepoAccess,
  hasTaskAccess,
  listProjectTaskRows,
  hasSessionAccess,
  type ScopedListCtx,
} from "../functions";
import { isEntityDeleted } from "../numId";
import { coordinatorProjectId, asWorkSession } from "../_sessions/record";
import {
  chatEntityKindValidator,
  chatRefValidator,
  type ChatEntityKind,
  type ChatRef,
} from "../validators";

export const chatSourceArgValidator = chatRefValidator;
export type ChatSourceArg = ChatRef;

export const chatSourceObjectValidator = v.object({
  kind: chatEntityKindValidator,
  id: v.string(),
  title: v.string(),
  numId: v.optional(v.number()),
  owner: v.string(),
  repo: v.string(),
  rootDirectory: v.optional(v.string()),
});

export const chatSourceSummaryValidator = v.union(
  v.null(),
  chatSourceObjectValidator,
);
type ChatSourceSummary = Infer<typeof chatSourceSummaryValidator>;

export type ChatSourceStoredFields = {
  sourceKind?: ChatEntityKind;
  sourceSessionId?: Id<"sessions">;
  sourceProjectId?: Id<"projects">;
};

export async function chatSourceFieldsForEntityId(
  db: GenericDatabaseReader<DataModel>,
  entityId: string,
): Promise<ChatSourceStoredFields | null> {
  const sessionChatId = db.normalizeId("sessionChats", entityId);
  const sessionId = sessionChatId
    ? (await db.get(sessionChatId))?.sessionId
    : db.normalizeId("sessions", entityId);
  if (sessionId) {
    const session = await db.get(sessionId);
    if (!session) return null;
    const projectId = coordinatorProjectId(session);
    if (projectId) return chatSourceFieldsForEntityId(db, projectId);
    return { sourceKind: "session", sourceSessionId: sessionId };
  }
  const projectId = db.normalizeId("projects", entityId);
  if (projectId) {
    return (await db.get(projectId))
      ? { sourceKind: "project", sourceProjectId: projectId }
      : null;
  }
  return null;
}

export async function repoIdForSource(
  db: GenericDatabaseReader<DataModel>,
  source: ChatSourceStoredFields,
): Promise<Id<"githubRepos"> | undefined> {
  if (source.sourceSessionId) {
    return (await db.get(source.sourceSessionId))?.repoId;
  }
  if (source.sourceProjectId) {
    return (await db.get(source.sourceProjectId))?.repoId;
  }
  return undefined;
}

export function chatSourceArgFromFields(
  row: ChatSourceStoredFields,
): ChatSourceArg | null {
  if (row.sourceKind === "session" && row.sourceSessionId) {
    return { kind: "session", sessionId: row.sourceSessionId };
  }
  if (row.sourceKind === "project" && row.sourceProjectId) {
    return { kind: "project", projectId: row.sourceProjectId };
  }
  return null;
}

export type RepoCache = Map<string, Promise<Doc<"githubRepos"> | null>>;

type SourceReader = QueryCtx & {
  userId: Id<"users">;
  canAccessRepo?: ScopedListCtx["canAccessRepo"];
};

export async function chatSourceFieldsFromArg(
  ctx: { db: DatabaseWriter; userId: Id<"users"> },
  source: ChatSourceArg | undefined,
  noun: "document" | "artifact",
): Promise<ChatSourceStoredFields> {
  if (source === undefined) return {};
  const denied = () =>
    new Error(`Not authorized to attach this ${noun} to that ${source.kind}.`);
  if (source.kind === "session") {
    const sessionId = ctx.db.normalizeId("sessions", String(source.sessionId));
    if (!sessionId) return {};
    const session = await ctx.db.get(sessionId);
    if (!session) return {};
    if (!(await canSeeSession(ctx.db, session, ctx.userId))) throw denied();
    const projectId = coordinatorProjectId(session);
    if (projectId) return chatSourceFieldsFromArg(ctx, { kind: "project", projectId }, noun);
    await rememberSource(ctx.db, session, noun === "document" ? "docs" : "artifacts");
    return { sourceKind: "session", sourceSessionId: sessionId };
  }
  const projectId = ctx.db.normalizeId("projects", String(source.projectId));
  if (!projectId) return {};
  const project = await ctx.db.get(projectId);
  if (!project) return {};
  if (!(await hasRepoAccess(ctx.db, project.repoId, ctx.userId))) {
    throw denied();
  }
  return { sourceKind: "project", sourceProjectId: projectId };
}

async function canSeeSession(
  db: GenericDatabaseReader<DataModel>,
  session: Doc<"sessions">,
  userId: Id<"users">,
  canAccessRepo?: ScopedListCtx["canAccessRepo"],
): Promise<boolean> {
  const work = asWorkSession(session);
  return work
    ? await hasTaskAccess(db, work, userId, canAccessRepo)
    : await hasSessionAccess(db, session, userId, canAccessRepo);
}

export async function callerCanSeeChatSource(
  ctx: SourceReader,
  source: ChatSourceArg,
): Promise<boolean> {
  if (source.kind === "session") {
    const session = await ctx.db.get(source.sessionId);
    return session ? await canSeeSession(ctx.db, session, ctx.userId, ctx.canAccessRepo) : false;
  }
  const project = await ctx.db.get(source.projectId);
  if (!project) return false;
  return ctx.canAccessRepo?.(project.repoId) ?? hasRepoAccess(ctx.db, project.repoId, ctx.userId);
}

export async function repoFromCache(
  ctx: QueryCtx,
  repoId: Id<"githubRepos">,
  cache: RepoCache,
): Promise<Doc<"githubRepos"> | null> {
  const key = String(repoId);
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  const repo = ctx.db.get(repoId);
  cache.set(key, repo);
  return repo;
}

function summarise(
  kind: ChatEntityKind,
  entity: { _id: string; title: string; numId?: number },
  repo: Doc<"githubRepos"> | null,
): ChatSourceSummary {
  if (repo === null) return null;
  return {
    kind,
    id: String(entity._id),
    title: entity.title,
    ...(entity.numId !== undefined ? { numId: entity.numId } : {}),
    owner: repo.owner,
    repo: repo.name,
    ...(repo.rootDirectory !== undefined
      ? { rootDirectory: repo.rootDirectory }
      : {}),
  };
}

async function summariseSession(
  ctx: QueryCtx,
  sessionId: Id<"sessions">,
  cache: RepoCache,
): Promise<ChatSourceSummary> {
  const session = await ctx.db.get(sessionId);
  if (!session || isEntityDeleted(session)) return null;
  return summarise(
    "session",
    session,
    await repoFromCache(ctx, session.repoId, cache),
  );
}

export async function resolveChatSource(
  ctx: QueryCtx,
  row: ChatSourceStoredFields,
  cache: RepoCache,
  fallbackSessionId?: Id<"sessions">,
): Promise<ChatSourceSummary> {
  if (row.sourceKind === "session" && row.sourceSessionId) {
    return summariseSession(ctx, row.sourceSessionId, cache);
  }
  if (row.sourceKind === "project" && row.sourceProjectId) {
    const project = await ctx.db.get(row.sourceProjectId);
    if (!project) return null;
    return summarise(
      "project",
      project,
      await repoFromCache(ctx, project.repoId, cache),
    );
  }
  if (fallbackSessionId) {
    return summariseSession(ctx, fallbackSessionId, cache);
  }
  return null;
}

type ChatSourceTable = "docs" | "artifacts" | "chatLogEntries";

export function listRowsForChatSource(
  ctx: QueryCtx,
  table: "docs",
  source: ChatSourceArg,
  createdAfter?: number,
): Promise<Doc<"docs">[]>;
export function listRowsForChatSource(
  ctx: QueryCtx,
  table: "artifacts",
  source: ChatSourceArg,
  createdAfter?: number,
): Promise<Doc<"artifacts">[]>;
export function listRowsForChatSource(
  ctx: QueryCtx,
  table: "chatLogEntries",
  source: ChatSourceArg,
  createdAfter?: number,
): Promise<Doc<"chatLogEntries">[]>;
export async function listRowsForChatSource(
  ctx: QueryCtx,
  table: ChatSourceTable,
  source: ChatSourceArg,
  createdAfter = 0,
): Promise<Doc<ChatSourceTable>[]> {
  return sourceRows(ctx, table, source, createdAfter);
}

async function sourceRows(
  ctx: QueryCtx,
  table: ChatSourceTable,
  source: ChatSourceArg,
  createdAfter = 0,
): Promise<Doc<ChatSourceTable>[]> {
  const query = ctx.db.query(table);
  if (source.kind === "session") {
    return query
      .withIndex("by_source_session", (q) =>
        q
          .eq("sourceSessionId", source.sessionId)
          .gt("_creationTime", createdAfter),
      )
      .order("desc")
      .collect();
  }
  return query
    .withIndex("by_source_project", (q) =>
      q
        .eq("sourceProjectId", source.projectId)
        .gt("_creationTime", createdAfter),
    )
    .order("desc")
    .collect();
}

export function listRowsForChatRollUp(
  ctx: QueryCtx & { userId: Id<"users"> },
  table: "docs",
  source: ChatSourceArg,
): Promise<Doc<"docs">[]>;
export function listRowsForChatRollUp(
  ctx: QueryCtx & { userId: Id<"users"> },
  table: "artifacts",
  source: ChatSourceArg,
): Promise<Doc<"artifacts">[]>;
export function listRowsForChatRollUp(
  ctx: QueryCtx & { userId: Id<"users"> },
  table: "chatLogEntries",
  source: ChatSourceArg,
): Promise<Doc<"chatLogEntries">[]>;
export async function listRowsForChatRollUp(
  ctx: SourceReader,
  table: ChatSourceTable,
  source: ChatSourceArg,
): Promise<Doc<ChatSourceTable>[]> {
  if (source.kind !== "project") return sourceRows(ctx, table, source);
  const [direct, sources] = await Promise.all([
    sourceRows(ctx, table, source),
    table === "chatLogEntries" ? null : projectSources(ctx.db, source.projectId),
  ]);
  const sessionIds = table === "chatLogEntries" ? undefined : sources?.[table];
  const tasks = await listProjectTaskRows(ctx.db, source.projectId, ctx.userId, {
    sessionIds, canAccessRepo: ctx.canAccessRepo,
  });
  const sessions = tasks.filter(task => task.canAccess).map(task => task.session);
  const groups = await Promise.all(
    sessions.map((session) =>
      sourceRows(ctx, table, { kind: "session", sessionId: session._id }),
    ),
  );
  return direct.concat(groups.flat()).sort((a, b) => b._creationTime - a._creationTime);
}
