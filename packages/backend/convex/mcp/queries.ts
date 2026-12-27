import { WORK_STATUSES, type TaskStatus } from "@eva/shared/taskMeta";
import { computerRoom } from "@eva/shared/computers";
import { internalQuery, type QueryCtx } from "../_generated/server";
import { v, type Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { chatCounts, computersOf } from "../_computers/access";
import { computerChoiceValidator } from "../_validators/tableFields";
import { gatherAccessibleRepos } from "../_githubRepos/helpers";
import {
  hasRepoAccess,
  hasSessionAccess,
  isOnSomeoneElsesComputer,
} from "../functions";
import type { ProjectStage } from "@eva/shared/projectStatus";
import { PROJECT_STAGES } from "@eva/shared/projectView";
import { projectStageValidator } from "../_validators/enums";
import { derivedProjectStage } from "../_projects/taskTable";
import { archivedProjectIds, isEntityDeleted } from "../numId";
import { isSessionArchived } from "../_sessions/archive";
import { findCoordinatorSession } from "../_sessions/owner";
import {
  isWorkSession,
  asWorkSession,
  type WorkSession,
} from "../_sessions/record";
import { MCP_ENTITY_KINDS, type McpEntityKind } from "./projectScope";
import { takeMatching } from "../_shared/takeMatching";
import {
  pagedReader,
  readAllPages,
  READ_PAGE_SIZE,
  SMALL_SET_LIMIT,
} from "../_shared/readLimits";
import { projectSandboxStatus } from "../_sessions/ownedSession";
import { listSelectableAccountsFor } from "../_userProviderAccounts/listing";
import {
  SANDBOX_STATUSES,
  getAIModelProvider,
  prOriginValidator,
  prStateValidator,
  systemSenderValidator,
  type SystemSender,
} from "../validators";
import {
  findPullRequestByUrl,
  listOwnerPullRequests,
  sessionRepoPullRequest,
  type PrOwnerRef,
} from "../_pullRequests/store";
import { findOpenTurn } from "../_chat/turnStore";
import {
  hasOpenChatTurn,
  openChatEntityIdsFor,
  openChatEntityIdsForRepo,
  projectIsExecuting,
  sessionIsExecuting,
} from "../_chat/turnProjection";

export const checkRepoAccessForUser = internalQuery({
  args: { repoId: v.string(), userId: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args): Promise<boolean> => {
    const repoId = ctx.db.normalizeId("githubRepos", args.repoId);
    const userId = ctx.db.normalizeId("users", args.userId);
    return repoId && userId ? hasRepoAccess(ctx.db, repoId, userId) : false;
  },
});

async function turnPeople(ctx: QueryCtx, id: string) {
  const chatId = ctx.db.normalizeId("sessionChats", id);
  const turn = chatId ? await findOpenTurn(ctx, chatId) : null;
  return turn?.askedBy === undefined
    ? null
    : { askedBy: turn.askedBy, steeredBy: turn.steeredBy ?? [] };
}

/** Who wrote in the chat's open turn: the person it answers, then anyone who steered it. */
export const openTurnPeople = internalQuery({
  args: { chatId: v.string() },
  returns: v.union(
    v.object({ askedBy: v.id("users"), steeredBy: v.array(v.id("users")) }),
    v.null(),
  ),
  handler: (ctx, args) => turnPeople(ctx, args.chatId),
});

export const getUserByClerkId = internalQuery({
  args: { clerkUserId: v.string() },
  handler: async (ctx, { clerkUserId }) => {
    return ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkUserId))
      .first();
  },
});

export const listUserRepos = internalQuery({
  args: { userId: v.string() },
  returns: v.array(
    v.object({
      id: v.string(),
      owner: v.string(),
      name: v.string(),
      rootDirectory: v.union(v.string(), v.null()),
      mcpRootPrompt: v.union(v.string(), v.null()),
      hidden: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    const userId = ctx.db.normalizeId("users", args.userId);
    if (!userId) return [];
    const repos = await gatherAccessibleRepos(ctx.db, userId, true);
    return repos.map((repo) => ({
      id: repo._id,
      owner: repo.owner,
      name: repo.name,
      rootDirectory: repo.rootDirectory ?? null,
      mcpRootPrompt: repo.mcpRootPrompt ?? null,
      hidden: repo.hidden === true,
    }));
  },
});

export const listUserTeams = internalQuery({
  args: { userId: v.string() },
  returns: v.array(v.object({ id: v.string(), name: v.string() })),
  handler: async (ctx, args) => {
    const userId = ctx.db.normalizeId("users", args.userId);
    if (!userId) return [];
    const memberships = await ctx.db
      .query("teamMembers")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(SMALL_SET_LIMIT);
    const teams = await Promise.all(
      memberships.map((m) => ctx.db.get(m.teamId)),
    );
    return teams.flatMap((team) =>
      team ? [{ id: team._id, name: team.name }] : [],
    );
  },
});

type ChatTargetHit =
  | { kind: "session"; doc: Doc<"sessions"> }
  | { kind: "project"; doc: Doc<"projects"> };

export const mcpEntityKindValidator = v.union(
  v.literal("session"),
  v.literal("project"),
);

function kindsToSearch(kind: McpEntityKind | undefined): readonly McpEntityKind[] {
  if (kind === undefined) return MCP_ENTITY_KINDS;
  return MCP_ENTITY_KINDS.filter((candidate) => candidate === kind);
}

async function findById(
  ctx: QueryCtx,
  id: string,
  kinds: readonly McpEntityKind[],
): Promise<ChatTargetHit | null> {
  for (const kind of kinds) {
    if (kind === "session") {
      const sessionId = ctx.db.normalizeId("sessions", id);
      const doc = sessionId ? await ctx.db.get(sessionId) : null;
      if (doc) return { kind, doc };
    } else {
      const projectId = ctx.db.normalizeId("projects", id);
      const doc = projectId ? await ctx.db.get(projectId) : null;
      if (doc) return { kind, doc };
    }
  }
  return null;
}

async function findByPrUrl(
  ctx: QueryCtx,
  prUrl: string,
  kinds: readonly McpEntityKind[],
): Promise<ChatTargetHit | null> {
  const row = await findPullRequestByUrl(ctx.db, prUrl);
  if (!row) return null;
  const owner = row.owner;
  if (owner.kind === "session" && kinds.includes("session")) {
    const doc = await ctx.db.get(owner.sessionId);
    return doc ? { kind: "session", doc } : null;
  }
  if (owner.kind === "project" && kinds.includes("project")) {
    const doc = await ctx.db.get(owner.projectId);
    return doc ? { kind: "project", doc } : null;
  }
  return null;
}

async function findByNumId(
  ctx: QueryCtx,
  numId: number,
  rawRepoId: string | undefined,
  kinds: readonly McpEntityKind[],
): Promise<ChatTargetHit | null> {
  const repoId = rawRepoId
    ? ctx.db.normalizeId("githubRepos", rawRepoId)
    : null;
  if (!repoId || kinds.length !== 1) return null;
  const [kind] = kinds;

  if (kind === "session") {
    const doc = await ctx.db
      .query("sessions")
      .withIndex("by_repo_and_numId", (q) =>
        q.eq("repoId", repoId).eq("numId", numId),
      )
      .first();
    return doc ? { kind, doc } : null;
  }
  const doc = await ctx.db
    .query("projects")
    .withIndex("by_repo_and_numId", (q) =>
      q.eq("repoId", repoId).eq("numId", numId),
    )
    .first();
  return doc ? { kind: "project", doc } : null;
}

async function findChatTargetByRef(
  ctx: QueryCtx,
  ref: {
    kind?: McpEntityKind;
    id?: string;
    prUrl?: string;
    numId?: number;
    repoId?: string;
  },
): Promise<ChatTargetHit | null> {
  const kinds = kindsToSearch(ref.kind);
  if (kinds.length === 0) return null;
  if (ref.id !== undefined) return await findById(ctx, ref.id, kinds);
  if (ref.prUrl !== undefined) return await findByPrUrl(ctx, ref.prUrl, kinds);
  if (ref.numId !== undefined) {
    return await findByNumId(ctx, ref.numId, ref.repoId, kinds);
  }
  return null;
}

async function projectNumIdOf(
  ctx: QueryCtx,
  projectId: Id<"projects"> | undefined,
): Promise<number | undefined> {
  if (projectId === undefined) return undefined;
  return (await ctx.db.get(projectId))?.numId;
}

const chatTargetValidator = v.object({
  kind: mcpEntityKindValidator,
  targetId: v.string(),
  numId: v.optional(v.number()),
  title: v.string(),
  status: v.string(),
  prUrl: v.optional(v.string()),
  branchName: v.optional(v.string()),
  repoId: v.id("githubRepos"),
  repoOwner: v.string(),
  repoName: v.string(),
  repoRootDirectory: v.optional(v.string()),
  sandboxStatus: v.string(),
  sandboxId: v.optional(v.string()),
  devPort: v.optional(v.number()),
  sandboxSessionId: v.optional(v.id("sessions")),
  projectId: v.optional(v.id("projects")),
  projectNumId: v.optional(v.number()),
});

export const resolveChatTargetForUser = internalQuery({
  args: {
    userId: v.string(),
    kind: v.optional(mcpEntityKindValidator),
    id: v.optional(v.string()),
    numId: v.optional(v.number()),
    prUrl: v.optional(v.string()),
    repoId: v.optional(v.string()),
    includeDeleted: v.optional(v.boolean()),
  },
  returns: v.union(v.null(), chatTargetValidator),
  handler: async (
    ctx,
    args,
  ): Promise<Infer<typeof chatTargetValidator> | null> => {
    const userId = ctx.db.normalizeId("users", args.userId);
    if (!userId) return null;

    const hit = await findChatTargetByRef(ctx, args);
    if (!hit) return null;
    const repoId = hit.doc.repoId;
    const allowed =
      hit.kind === "session"
        ? await hasSessionAccess(ctx.db, hit.doc, userId)
        : await hasRepoAccess(ctx.db, repoId, userId);
    if (!allowed) return null;
    const repo = await ctx.db.get(repoId);
    if (!repo) return null;
    const repoColumns = {
      repoId,
      repoOwner: repo.owner,
      repoName: repo.name,
      repoRootDirectory: repo.rootDirectory,
    };

    if (hit.kind === "project") {
      const project = hit.doc;
      const coordinator = await findCoordinatorSession(ctx.db, project._id);
      return {
        kind: hit.kind,
        targetId: project._id,
        numId: project.numId,
        title: project.title,
        status: await derivedProjectStage(ctx.db, project),
        prUrl: project.prUrl,
        branchName: project.branchName,
        ...repoColumns,
        sandboxStatus: coordinator?.status ?? "closed",
        sandboxId: coordinator?.sandboxId,
        devPort: coordinator?.devPort ?? repo.devPort,
        sandboxSessionId: coordinator?._id,
        projectId: project._id,
      };
    }

    const session = hit.doc;
    const work = asWorkSession(session);
    const deleted = (work ?? session).deletedAt !== undefined;
    if (deleted && args.includeDeleted !== true) return null;
    const projectId = work?.projectId;
    return {
      kind: hit.kind,
      targetId: session._id,
      numId: session.numId,
      title: work?.title ?? session.title,
      status: work?.workStatus ?? session.status,
      prUrl: work?.prUrl ?? session.prUrl,
      branchName: session.branchName,
      ...repoColumns,
      sandboxStatus: session.status,
      sandboxId: session.sandboxId,
      devPort: session.devPort ?? repo.devPort,
      projectId,
      projectNumId: await projectNumIdOf(ctx, projectId),
    };
  },
});

const MAX_ENTITY_PAGE = 50;

const ENTITY_SCAN_BUDGET = 300;

const listedEntityValidator = v.object({
  kind: mcpEntityKindValidator,
  id: v.string(),
  numId: v.optional(v.number()),
  title: v.string(),
  status: v.string(),
  sandboxStatus: v.string(),
  isExecuting: v.boolean(),
  archived: v.optional(v.boolean()),
  prUrl: v.optional(v.string()),
  prUrls: v.optional(v.array(v.string())),
  branchName: v.optional(v.string()),
  updatedAt: v.number(),
  repoId: v.id("githubRepos"),
  repoOwner: v.string(),
  repoName: v.string(),
  repoRootDirectory: v.optional(v.string()),
  linkedRepoCount: v.optional(v.number()),
  projectId: v.optional(v.id("projects")),
  projectNumId: v.optional(v.number()),
});

type ListedEntity = Infer<typeof listedEntityValidator>;

function asSessionStatus(
  status: string,
): (typeof SANDBOX_STATUSES)[number] | undefined {
  return SANDBOX_STATUSES.find((candidate) => candidate === status);
}

function asWorkStatus(
  status: string,
): TaskStatus | undefined {
  return WORK_STATUSES.find((candidate) => candidate === status);
}

function asProjectStage(status: string): ProjectStage | undefined {
  return PROJECT_STAGES.find((candidate) => candidate === status);
}

function rowsPerScan(
  limit: number,
  repoCount: number,
  kindCount: number,
): number {
  const scans = Math.max(repoCount * kindCount, 1);
  return Math.max(1, Math.min(limit, Math.floor(ENTITY_SCAN_BUDGET / scans)));
}

function liveWorkSessions(
  rows: readonly Doc<"sessions">[],
  archivedProjects: ReadonlySet<string>,
): WorkSession[] {
  return rows.map(asWorkSession).filter(
    (row): row is WorkSession =>
      row !== null &&
      row.deletedAt === undefined &&
      (row.projectId === undefined || !archivedProjects.has(row.projectId)),
  );
}

async function scanSessions(
  ctx: QueryCtx,
  repoId: Id<"githubRepos">,
  status: string | undefined,
  take: number,
): Promise<WorkSession[]> {
  const archivedProjects = await archivedProjectIds(ctx.db, repoId);
  const workStatus = status === undefined ? undefined : asWorkStatus(status);
  if (workStatus !== undefined) {
    const rows = await ctx.db
      .query("sessions")
      .withIndex("by_repo_workStatus_deleted_creator", (q) =>
        q.eq("repoId", repoId).eq("workStatus", workStatus).eq("deletedAt", undefined),
      )
      .order("desc")
      .take(take);
    return liveWorkSessions(rows, archivedProjects);
  }
  if (status !== undefined) {
    const narrowed = asSessionStatus(status);
    if (narrowed === undefined) return [];
    const rows = await takeMatching(
      (cursor, numItems) =>
        pagedReader(ctx.db)
          .query("sessions")
          .withIndex("by_repo_and_status", (q) =>
            q.eq("repoId", repoId).eq("status", narrowed),
          )
          .order("desc")
          .paginate({ cursor, numItems }),
      (row) => isWorkSession(row) && !isEntityDeleted(row),
      take,
    );
    return liveWorkSessions(rows, archivedProjects);
  }
  const rows = await takeMatching(
    (cursor, numItems) =>
      pagedReader(ctx.db)
        .query("sessions")
        .withIndex("by_repo_and_updatedAt", (q) => q.eq("repoId", repoId))
        .order("desc")
        .paginate({ cursor, numItems }),
    (row) => isWorkSession(row) && !isEntityDeleted(row),
    take,
  );
  return liveWorkSessions(rows, archivedProjects);
}

async function scanProjects(
  ctx: QueryCtx,
  repoId: Id<"githubRepos">,
  status: string | undefined,
  take: number,
): Promise<Doc<"projects">[]> {
  if (status !== undefined) {
    const narrowed = asProjectStage(status);
    if (narrowed === undefined) return [];
    const rows = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("projects")
        .withIndex("by_repo_and_archived", (q) =>
          q.eq("repoId", repoId).eq("archivedAt", undefined),
        )
        .order("desc")
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    const stages = await Promise.all(
      rows.map((row) => derivedProjectStage(ctx.db, row)),
    );
    return rows.filter((_, index) => stages[index] === narrowed).slice(0, take);
  }
  return ctx.db
    .query("projects")
    .withIndex("by_repo_and_archived", (q) =>
      q.eq("repoId", repoId).eq("archivedAt", undefined),
    )
    .order("desc")
    .take(take);
}

type RepoRow = Pick<
  Doc<"githubRepos">,
  "_id" | "owner" | "name" | "rootDirectory"
>;

function repoColumns(repo: RepoRow) {
  return {
    repoId: repo._id,
    repoOwner: repo.owner,
    repoName: repo.name,
    repoRootDirectory: repo.rootDirectory,
  };
}

export const listEntitiesForUser = internalQuery({
  args: {
    userId: v.string(),
    repoIds: v.array(v.string()),
    kind: v.optional(mcpEntityKindValidator),
    status: v.optional(v.string()),
    limit: v.number(),
  },
  returns: v.object({
    entities: v.array(listedEntityValidator),
    truncated: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const userId = ctx.db.normalizeId("users", args.userId);
    if (!userId) return { entities: [], truncated: false };

    const limit = Math.min(
      Math.max(Math.trunc(args.limit), 1),
      MAX_ENTITY_PAGE,
    );
    const kinds = kindsToSearch(args.kind);
    const repoIds = args.repoIds
      .map((rawRepoId) => ctx.db.normalizeId("githubRepos", rawRepoId))
      .filter((repoId) => repoId !== null);
    const take = rowsPerScan(limit, repoIds.length, kinds.length);
    const rows: ListedEntity[] = [];

    await Promise.all(
      repoIds.map(async (repoId) => {
        if (!(await hasRepoAccess(ctx.db, repoId, userId))) return;
        const [repo, openChatEntityIds] = await Promise.all([
          ctx.db.get(repoId),
          openChatEntityIdsForRepo(ctx.db, repoId),
        ]);
        if (!repo) return;
        const columns = repoColumns(repo);

        await Promise.all(
          kinds.map(async (kind) => {
            if (kind === "session") {
              const docs = (
                await scanSessions(ctx, repoId, args.status, take)
              ).filter((doc) => !isOnSomeoneElsesComputer(doc, userId));
              const sessionRows = await Promise.all(
                docs.map(async (doc) => ({
                  kind,
                  id: doc._id,
                  numId: doc.numId,
                  title: doc.title,
                  status: doc.workStatus,
                  sandboxStatus: doc.status,
                  isExecuting: sessionIsExecuting(doc, openChatEntityIds),
                  archived: isSessionArchived(doc),
                  prUrl: doc.prUrl,
                  branchName: doc.branchName,
                  updatedAt: doc.updatedAt ?? doc._creationTime,
                  linkedRepoCount: doc.linkedRepoCount,
                  projectId: doc.projectId,
                  projectNumId: await projectNumIdOf(ctx, doc.projectId),
                  ...columns,
                })),
              );
              rows.push(...sessionRows);
              return;
            }

            const docs = await scanProjects(ctx, repoId, args.status, take);
            const projectRows = await Promise.all(
              docs.map(async (doc) => {
                const [stage, sandboxStatus] = await Promise.all([
                  derivedProjectStage(ctx.db, doc),
                  projectSandboxStatus(ctx.db, doc),
                ]);
                return {
                  kind,
                  id: doc._id,
                  numId: doc.numId,
                  title: doc.title,
                  status: stage,
                  sandboxStatus: sandboxStatus ?? "closed",
                  isExecuting: projectIsExecuting(doc, openChatEntityIds),
                  prUrl: doc.prUrl,
                  branchName: doc.branchName,
                  updatedAt: doc.updatedAt ?? doc._creationTime,
                  ...columns,
                };
              }),
            );
            rows.push(...projectRows);
          }),
        );
      }),
    );

    rows.sort((a, b) => b.updatedAt - a.updatedAt);
    const page = rows.slice(0, limit);

    const entities = await Promise.all(
      page.map(async (row) => {
        const owner = chatTargetOwner(ctx, row.kind, row.id);
        if (owner === null) return row;
        const prs = await listOwnerPullRequests(ctx.db, owner);
        return prs.length > 1
          ? { ...row, prUrls: prs.map((pr) => pr.prUrl) }
          : row;
      }),
    );

    return { entities, truncated: rows.length > limit || take < limit };
  },
});

const AGENT_SCAN_PER_REPO = 50;

export const listAgentSessions = internalQuery({
  args: {
    userId: v.string(),
    repoIds: v.array(v.string()),
    includeIdle: v.boolean(),
  },
  returns: v.array(
    v.object({
      kind: v.literal("session"),
      id: v.string(),
      numId: v.optional(v.number()),
      repoId: v.string(),
      title: v.string(),
      status: v.string(),
      sandboxStatus: v.string(),
      isExecuting: v.boolean(),
      updatedAt: v.number(),
      projectId: v.optional(v.string()),
    }),
  ),
  handler: async (ctx, args) => {
    const userId = ctx.db.normalizeId("users", args.userId);
    if (!userId) return [];
    const perRepo = await Promise.all(
      args.repoIds.map(async (rawRepoId) => {
        const repoId = ctx.db.normalizeId("githubRepos", rawRepoId);
        if (!repoId || !(await hasRepoAccess(ctx.db, repoId, userId))) {
          return [];
        }
        const [openChatEntityIds, rows, archivedProjects] = await Promise.all([
          openChatEntityIdsForRepo(ctx.db, repoId),
          takeMatching(
            (cursor, numItems) =>
              pagedReader(ctx.db)
                .query("sessions")
                .withIndex("by_repo_and_updatedAt", (q) => q.eq("repoId", repoId))
                .order("desc")
                .paginate({ cursor, numItems }),
            (row) =>
              isWorkSession(row) &&
              !isEntityDeleted(row) &&
              !isSessionArchived(row) &&
              !isOnSomeoneElsesComputer(row, userId),
            AGENT_SCAN_PER_REPO,
          ),
          archivedProjectIds(ctx.db, repoId),
        ]);
        const live = liveWorkSessions(rows, archivedProjects);
        return live.map((session) => ({
          kind: "session" as const,
          id: String(session._id),
          numId: session.numId,
          repoId: String(repoId),
          title: session.title,
          status: session.workStatus,
          sandboxStatus: session.status,
          isExecuting: sessionIsExecuting(session, openChatEntityIds),
          updatedAt: session.updatedAt ?? session._creationTime,
          projectId:
            session.projectId === undefined ? undefined : String(session.projectId),
        }));
      }),
    );
    return perRepo
      .flat()
      .filter((agent) => args.includeIdle || agent.isExecuting)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  },
});

export const projectStage = internalQuery({
  args: { projectId: v.string() },
  returns: v.union(projectStageValidator, v.null()),
  handler: async (ctx, args) => {
    const projectId = ctx.db.normalizeId("projects", args.projectId);
    const project = projectId ? await ctx.db.get(projectId) : null;
    return project ? await derivedProjectStage(ctx.db, project) : null;
  },
});

export const entityIsExecuting = internalQuery({
  args: { kind: mcpEntityKindValidator, id: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { kind, id }) => {
    if (kind === "session") {
      const chatId = ctx.db.normalizeId("sessionChats", id);
      if (chatId) return await hasOpenChatTurn(ctx.db, chatId);
      const sessionId = ctx.db.normalizeId("sessions", id);
      if (!sessionId) return false;
      const session = await ctx.db.get(sessionId);
      if (!session) return false;
      return sessionIsExecuting(
        session,
        await openChatEntityIdsFor(ctx.db, sessionId),
      );
    }
    const projectId = ctx.db.normalizeId("projects", id);
    if (!projectId) return false;
    const project = await ctx.db.get(projectId);
    return project
      ? projectIsExecuting(
          project,
          await openChatEntityIdsFor(ctx.db, projectId),
        )
      : false;
  },
});

/** The repos that hold `key` themselves or through their team, in order. */
export const reposWithEnvVar = internalQuery({
  args: { repoIds: v.array(v.string()), key: v.string() },
  returns: v.array(v.string()),
  handler: async (ctx, { repoIds, key }): Promise<string[]> => {
    const teamHasKey = new Map<string, Promise<boolean>>();
    const teamHoldsKey = (teamId: Id<"teams">): Promise<boolean> => {
      const cached = teamHasKey.get(teamId);
      if (cached) return cached;
      const pending = ctx.db
        .query("teamEnvVars")
        .withIndex("by_team", (q) => q.eq("teamId", teamId))
        .first()
        .then(
          (teamVars) => teamVars?.vars.some((e) => e.key === key) ?? false,
        );
      teamHasKey.set(teamId, pending);
      return pending;
    };

    const hits = await Promise.all(
      repoIds.map(async (rawId) => {
        const repoId = ctx.db.normalizeId("githubRepos", rawId);
        if (!repoId) return false;
        const [repoVars, repo] = await Promise.all([
          ctx.db
            .query("repoEnvVars")
            .withIndex("by_repo", (q) => q.eq("repoId", repoId))
            .first(),
          ctx.db.get(repoId),
        ]);
        if (repoVars?.vars.some((e) => e.key === key)) {
          return true;
        }
        const teamId = repo?.teamId;
        return teamId ? teamHoldsKey(teamId) : false;
      }),
    );
    return repoIds.filter((_, index) => hits[index]);
  },
});

function chatTargetOwner(
  ctx: QueryCtx,
  kind: McpEntityKind,
  id: string,
): PrOwnerRef | null {
  if (kind === "session") {
    const sessionId = ctx.db.normalizeId("sessions", id);
    return sessionId ? { kind, sessionId } : null;
  }
  const projectId = ctx.db.normalizeId("projects", id);
  return projectId ? { kind, projectId } : null;
}

export const mcpPullRequestValidator = v.object({
  url: v.string(),
  number: v.number(),
  state: prStateValidator,
  branch: v.optional(v.string()),
  primary: v.boolean(),
  openedBy: prOriginValidator,
  watched: v.boolean(),
});

export function toMcpPullRequests(
  rows: readonly Doc<"pullRequests">[],
): Infer<typeof mcpPullRequestValidator>[] {
  return [...rows]
    .sort((a, b) => Number(b.primary) - Number(a.primary))
    .map((pr) => ({
      url: pr.prUrl,
      number: pr.prNumber,
      state: pr.state,
      branch: pr.headBranch,
      primary: pr.primary,
      openedBy: pr.origin,
      watched: pr.watch !== undefined,
    }));
}

export const chatPullRequests = internalQuery({
  args: { kind: mcpEntityKindValidator, id: v.string() },
  returns: v.array(mcpPullRequestValidator),
  handler: async (ctx, { kind, id }) => {
    const owner = chatTargetOwner(ctx, kind, id);
    if (owner === null) return [];
    return toMcpPullRequests(await listOwnerPullRequests(ctx.db, owner));
  },
});

export const mcpLinkedRepoValidator = v.object({
  repo: v.string(),
  path: v.string(),
  branch: v.string(),
  prUrl: v.optional(v.string()),
  prState: v.optional(prStateValidator),
});

export type McpLinkedRepo = Infer<typeof mcpLinkedRepoValidator>;

export const sessionLinkedRepos = internalQuery({
  args: { sessionId: v.string() },
  returns: v.array(mcpLinkedRepoValidator),
  handler: async (ctx, { sessionId }): Promise<McpLinkedRepo[]> => {
    const id = ctx.db.normalizeId("sessions", sessionId);
    if (!id) return [];
    const [links, prs] = await Promise.all([
      ctx.db
        .query("sessionRepos")
        .withIndex("by_session", (q) => q.eq("sessionId", id))
        .take(SMALL_SET_LIMIT),
      listOwnerPullRequests(ctx.db, { kind: "session", sessionId: id }),
    ]);
    return links.map((link) => {
      const pr = sessionRepoPullRequest(prs, link._id);
      return {
        repo: `${link.owner}/${link.name}`,
        path: link.path,
        branch: link.branchName,
        prUrl: pr?.prUrl,
        prState: pr?.state,
      };
    });
  },
});

export const resolveMcpProviderAccount = internalQuery({
  args: {
    account: v.optional(v.string()),
    scope: v.union(
      v.object({
        kind: v.literal("chat"),
        chatId: v.string(),
        model: v.string(),
      }),
      v.object({
        kind: v.literal("creator"),
        userId: v.string(),
        repoId: v.string(),
      }),
    ),
  },
  returns: v.union(
    v.object({
      ok: v.literal(true),
      providerAccountId: v.union(v.id("userProviderAccounts"), v.null()),
    }),
    v.object({ ok: v.literal(false), error: v.string() }),
  ),
  handler: async (
    ctx,
    { account, scope },
  ): Promise<
    | { ok: true; providerAccountId: Id<"userProviderAccounts"> | null }
    | { ok: false; error: string }
  > => {
    let ownerUserId: Id<"users">;
    let model: string | undefined;
    if (scope.kind === "chat") {
      const chatId = ctx.db.normalizeId("sessionChats", scope.chatId);
      const chat = chatId ? await ctx.db.get(chatId) : null;
      const session = chat ? await ctx.db.get(chat.sessionId) : null;
      if (!chat || !session) return { ok: false, error: "Chat not found." };
      if (account === undefined) {
        return { ok: true, providerAccountId: chat.providerAccountId ?? null };
      }
      ownerUserId = session.createdBy ?? session.userId;
      model = scope.model;
    } else {
      const repoId = ctx.db.normalizeId("githubRepos", scope.repoId);
      const userId = ctx.db.normalizeId("users", scope.userId);
      const repo = repoId ? await ctx.db.get(repoId) : null;
      if (!repo || !userId) return { ok: false, error: "Repo not found." };
      if (account === undefined) return { ok: true, providerAccountId: null };
      ownerUserId = userId;
      model = repo.defaultModel;
    }

    const wanted = account.trim().toLowerCase();
    if (wanted === "team") return { ok: true, providerAccountId: null };
    const provider = getAIModelProvider(model);
    const pool = await listSelectableAccountsFor(ctx, ownerUserId);
    const byId = pool.find((row) => String(row._id) === account.trim());
    if (byId) return { ok: true, providerAccountId: byId._id };
    const byName = pool.filter(
      (row) =>
        row.provider === provider && row.label.trim().toLowerCase() === wanted,
    );
    const [only] = byName;
    if (byName.length === 1 && only) {
      return { ok: true, providerAccountId: only._id };
    }
    const options = pool
      .filter((row) => row.provider === provider)
      .map(
        (row) =>
          `"${row.label}" (id ${row._id}${row.isOwn ? ", own" : ", shared"})`,
      );
    const choices = [...options, '"team"'].join(", ");
    return {
      ok: false,
      error:
        byName.length > 1
          ? `Several ${provider} accounts belong to "${account}". Pass one by id: ${choices}.`
          : `No ${provider} account "${account}" you can use. Choose one of: ${choices}.`,
    };
  },
});

/**
 * Finds one of the user's own computers for a new chat. In a chat that teammates
 * can write in, only a turn that the user alone wrote may use their computer.
 */
export const resolveMcpComputer = internalQuery({
  args: {
    computer: v.string(),
    userId: v.string(),
    sharedChat: v.optional(v.object({ chatId: v.optional(v.string()) })),
    now: v.number(),
  },
  returns: v.union(
    v.object({ ok: v.literal(true), computerId: computerChoiceValidator }),
    v.object({ ok: v.literal(false), error: v.string() }),
  ),
  handler: async (
    ctx,
    { computer, userId: rawUserId, sharedChat, now },
  ): Promise<
    { ok: true; computerId: Id<"computers"> | "any" } | { ok: false; error: string }
  > => {
    const userId = ctx.db.normalizeId("users", rawUserId);
    if (!userId) return { ok: false, error: "User not found." };
    if (sharedChat) {
      const people = sharedChat.chatId === undefined ? null : await turnPeople(ctx, sharedChat.chatId);
      const writers = people ? [people.askedBy, ...people.steeredBy] : [];
      if (writers.length === 0 || writers.some((id) => id !== userId)) {
        return {
          ok: false,
          error: "Only the owner of a computer can start a chat on it, with their own message in this chat.",
        };
      }
    }

    const wanted = computer.trim().toLowerCase();
    const own = await computersOf(ctx.db, userId);
    if (own.length === 0) {
      return { ok: false, error: "The user has no computer in Eva. They can add one in Settings, Computers." };
    }
    if (wanted === "any") return { ok: true, computerId: "any" };
    const matches = own.filter(
      ({ _id, name }) => _id === computer.trim() || name.trim().toLowerCase() === wanted,
    );
    const [found] = matches;
    if (!found || matches.length > 1) {
      const choices = own.map(({ _id, name }) => `"${name}" (id ${_id})`).join(", ");
      return {
        ok: false,
        error: found
          ? `Several computers are named "${computer}". Pass one by id: ${choices}.`
          : `No computer "${computer}". Choose one of: ${choices}, "any".`,
      };
    }
    const room = computerRoom({ ...found, ...(await chatCounts(ctx, found)) }, now);
    return room.kind === "open"
      ? { ok: true, computerId: found._id }
      : { ok: false, error: `"${found.name}" cannot take a new chat now: ${room.label}.` };
  },
});

export const mcpCallerSender = internalQuery({
  args: {
    aveThreadId: v.optional(v.string()),
    chatId: v.optional(v.string()),
    sessionId: v.optional(v.string()),
  },
  returns: v.union(systemSenderValidator, v.null()),
  handler: async (ctx, args): Promise<SystemSender | null> => {
    if (args.aveThreadId !== undefined) return { kind: "ave" };
    const chatId =
      args.chatId === undefined
        ? null
        : ctx.db.normalizeId("sessionChats", args.chatId);
    const chat = chatId ? await ctx.db.get(chatId) : null;
    const sessionId =
      chat?.sessionId ??
      (args.sessionId === undefined
        ? null
        : ctx.db.normalizeId("sessions", args.sessionId));
    const session = sessionId ? await ctx.db.get(sessionId) : null;
    const name = session?.title.trim();
    return name ? { kind: "agent", name } : null;
  },
});
