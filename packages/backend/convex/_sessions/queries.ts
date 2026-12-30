import { computerWithReport } from "../_computers/access";
import { DEFAULT_SANDBOX_PROVIDER } from "@eva/shared";
import { LIST_LIMIT, READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import {
  authQuery,
  scopedListQuery,
  hasChatParentAccess,
  hasRepoAccess,
  hasSessionAccess,
  hasTaskAccess,
  isPrivateToSomeoneElse,
} from "../functions";
import { entityVisible } from "../numId";
import { firstUserMessagePreview } from "../_messages/preview";
import { findMainChat } from "../_sessionChats/helpers";
import {
  aiModelValidator,
  deploymentStatusValidator,
  normalizeAIModel,
  entityNumIdFields,
  softDeleteFields,
  prStateValidator,
  sessionFields,
  sessionStatusValidator,
} from "../validators";
import { sessionValidator } from "./helpers";
import {
  isOutsideReach,
  listStartedSessions,
  type SessionListReach,
  isSessionArchived,
  listRepoSessionsByArchive,
} from "./archive";
import {
  chatTurnFlagsForRepos,
  chatTurnFlagsForSessions,
  sessionIsExecuting,
} from "../_chat/turnProjection";
import { taskScheduledAt } from "../_agentTasks/runState";
import { POINT_READ_LIMIT, unreadLookupForList } from "../chatReads";
import {
  findCoordinatorSession,
  activeStandaloneSessions,
  isStandaloneSession,
  ownedSessionOwnerValidator,
  type OwnedSessionOwner,
} from "./owner";
import { displayStatus } from "@eva/shared/taskMeta";
import { asksPerson } from "./review";
import { asWorkSession } from "./record";
import { taskStatusValidator } from "../_validators/enums";
import { computerFields, sandboxProviderValidator } from "../_validators/tableFields";
import { sandboxProviderOf } from "../_sandbox/sandboxRef";
import {
  chatSeedSettings,
  chatSeedValidator,
  loadOwnerEntity,
  type OwnerEntity,
} from "./ownedSession";
import { findWorkChat } from "./ownerState";

const linkedFromValidator = v.object({
  owner: v.string(),
  name: v.string(),
  rootDirectory: v.optional(v.string()),
  label: v.optional(v.string()),
});

const sessionListItemValidator = v.object({
  _id: v.id("sessions"),
  _creationTime: v.number(),
  ...entityNumIdFields,
  ...softDeleteFields,
  repoId: v.id("githubRepos"),
  userId: v.id("users"),
  title: v.string(),
  branchName: v.optional(v.string()),
  baseBranch: v.optional(v.string()),
  prUrl: v.optional(v.string()),
  prState: v.optional(prStateValidator),
  sandboxId: v.optional(v.string()),
  sandboxError: v.optional(v.string()),
  updatedAt: v.optional(v.number()),
  status: sessionStatusValidator,
  archived: v.boolean(),
  createdBy: v.optional(v.id("users")),
  deploymentStatus: v.optional(deploymentStatusValidator),
  deploymentUrl: v.optional(v.string()),
  isExecuting: v.boolean(),
  hasUnread: v.boolean(),
  isAwaitingAnswer: v.boolean(),
  linkedFrom: v.optional(linkedFromValidator),
  linkedRepoCount: v.optional(v.number()),
  forkedFromSessionId: v.optional(v.id("sessions")),
  personal: sessionFields.personal,
  workStatus: sessionFields.workStatus,
  computerId: sessionFields.computerId,
  controlsComputer: sessionFields.controlsComputer,
  scheduledAt: v.optional(v.number()),
});

function toSessionListItem(
  session: Doc<"sessions">,
  openSessionIds: ReadonlySet<string>,
  isAwaitingAnswer: boolean,
  hasUnread: boolean,
  linkedFrom: { owner: string; name: string; rootDirectory?: string } | undefined,
) {
  return {
    linkedFrom,
    linkedRepoCount: session.linkedRepoCount,
    forkedFromSessionId: session.forkedFromSessionId,
    personal: session.personal,
    workStatus: session.workStatus,
    computerId: session.computerId,
    controlsComputer: session.controlsComputer,
    scheduledAt: taskScheduledAt(session),
    _id: session._id,
    _creationTime: session._creationTime,
    numId: session.numId,
    deletedAt: session.deletedAt,
    repoId: session.repoId,
    userId: session.userId,
    title: session.title,
    branchName: session.branchName,
    baseBranch: session.baseBranch,
    prUrl: session.prUrl,
    prState: session.prState,
    sandboxId: session.sandboxId,
    sandboxError: session.sandboxError,
    updatedAt: session.updatedAt,
    status: session.status,
    archived: isSessionArchived(session),
    createdBy: session.createdBy,
    deploymentStatus: session.deploymentStatus,
    deploymentUrl: session.deploymentUrl,
    isExecuting: sessionIsExecuting(session, openSessionIds),
    hasUnread,
    isAwaitingAnswer,
  };
}

function byMostRecentlyUpdated(a: Doc<"sessions">, b: Doc<"sessions">): number {
  return (b.updatedAt ?? b._creationTime) - (a.updatedAt ?? a._creationTime);
}

type LinkedSession = {
  session: Doc<"sessions">;
  linkedFrom: { owner: string; name: string; rootDirectory?: string };
};

async function gatherLinkedSessions(
  db: DatabaseReader,
  repoId: Id<"githubRepos">,
  viewerId: Id<"users">,
  archived: boolean,
  alreadyListed: ReadonlySet<string>,
  reach: SessionListReach,
): Promise<LinkedSession[]> {
  const links = await readAllPages((cursor) =>
    pagedReader(db)
      .query("sessionRepos")
      .withIndex("by_repo", (q) => q.eq("repoId", repoId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  const seen = new Set<string>(alreadyListed);
  const sessionIds: Array<Id<"sessions">> = [];
  for (const link of links) {
    const sessionKey = String(link.sessionId);
    if (seen.has(sessionKey)) continue;
    seen.add(sessionKey);
    sessionIds.push(link.sessionId);
  }
  const fetched = await Promise.all(sessionIds.map((id) => db.get(id)));
  const sessions = fetched.filter(
    (session): session is Doc<"sessions"> =>
      session !== null &&
      isStandaloneSession(session) &&
      session.deletedAt === undefined &&
      !isOutsideReach(session, viewerId, reach) &&
      isSessionArchived(session) === archived,
  );
  const primaryRepoIds = [...new Set(sessions.map((s) => s.repoId))];
  const primaryRepoDocs = await Promise.all(
    primaryRepoIds.map((id) => db.get(id)),
  );
  const primaryRepos = new Map<string, Doc<"githubRepos"> | null>();
  primaryRepoIds.forEach((id, i) => {
    primaryRepos.set(String(id), primaryRepoDocs[i]);
  });
  const rows: LinkedSession[] = [];

  for (const session of sessions) {
    const primaryRepo = primaryRepos.get(String(session.repoId));
    if (!primaryRepo) continue;
    rows.push({
      session,
      linkedFrom: {
        owner: primaryRepo.owner,
        name: primaryRepo.name,
        rootDirectory: primaryRepo.rootDirectory,
      },
    });
  }
  return rows;
}

async function toSessionListItems(
  db: DatabaseReader,
  userId: Id<"users">,
  repoId: Id<"githubRepos">,
  sessions: Doc<"sessions">[],
  archived: boolean,
  reach: SessionListReach,
) {
  const [linked, hasUnread] = await Promise.all([
    gatherLinkedSessions(
      db,
      repoId,
      userId,
      archived,
      new Set(sessions.map((session) => String(session._id))),
      reach,
    ),
    unreadLookupForList(db, userId, repoId, sessions.length),
  ]);
  const rows = [...sessions, ...linked.map((row) => row.session)];
  const { openIds: openSessionIds, awaitingAnswerIds } =
    rows.length <= POINT_READ_LIMIT
      ? await chatTurnFlagsForSessions(db, rows.map((session) => session._id))
      : await chatTurnFlagsForRepos(db, rows.map((session) => session.repoId));
  const linkedFromBySession = new Map(
    linked.map((row) => [String(row.session._id), row.linkedFrom]),
  );
  return Promise.all(
    rows
      .sort(byMostRecentlyUpdated)
      .map(async (session) =>
        toSessionListItem(
          session,
          openSessionIds,
          awaitingAnswerIds.has(String(session._id)) || asksPerson(session, userId),
          await hasUnread(session),
          linkedFromBySession.get(String(session._id)),
        ),
      ),
  );
}

export const list = scopedListQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(sessionListItemValidator),
  handler: async (ctx, args) => {
    if (!(await ctx.canAccessRepo(args.repoId))) return [];
    const sessions = await listStartedSessions(ctx.db, args.repoId, ctx.userId, "viewer");
    return toSessionListItems(ctx.db, ctx.userId, args.repoId, sessions, false, "viewer");
  },
});

/** `list` plus teammates' personal sessions, for "Show everyone's work" in the Work list. */
export const listEveryone = scopedListQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(sessionListItemValidator),
  handler: async (ctx, args) => {
    if (!(await ctx.canAccessRepo(args.repoId))) return [];
    const sessions = await listStartedSessions(ctx.db, args.repoId, ctx.userId, "everyone");
    return toSessionListItems(ctx.db, ctx.userId, args.repoId, sessions, false, "everyone");
  },
});

/** The viewer's own personal sessions that have not started, for the To Do section of the Work list. The Board holds the shared ones. */
export const listTodo = scopedListQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(sessionListItemValidator),
  handler: async (ctx, args) => {
    if (!(await ctx.canAccessRepo(args.repoId))) return [];
    const waiting = await ctx.db
      .query("sessions")
      .withIndex("by_repo_project_workStatus_deleted_personal_updatedAt", (q) =>
        q
          .eq("repoId", args.repoId)
          .eq("projectId", undefined)
          .eq("workStatus", "todo")
          .eq("deletedAt", undefined)
          .eq("personal", true),
      )
      .order("desc")
      .take(LIST_LIMIT);
    const own = waiting.filter(
      (session) => (session.createdBy ?? session.userId) === ctx.userId,
    );
    const hasUnread = await unreadLookupForList(ctx.db, ctx.userId, args.repoId, own.length);
    return Promise.all(
      own.map(async (session) =>
        toSessionListItem(
          session,
          new Set(),
          asksPerson(session, ctx.userId),
          await hasUnread(session),
          undefined,
        ),
      ),
    );
  },
});

export const listArchived = scopedListQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(sessionListItemValidator),
  handler: async (ctx, args) => {
    if (!(await ctx.canAccessRepo(args.repoId))) return [];
    const sessions = await listRepoSessionsByArchive(ctx.db, args.repoId, ctx.userId, true);
    return toSessionListItems(ctx.db, ctx.userId, args.repoId, sessions, true, "viewer");
  },
});

export const getFirstMessagePreview = authQuery({
  args: { id: v.id("sessions") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.id);
    if (!session) return null;
    if (!(await hasSessionAccess(ctx.db, session, ctx.userId))) return null;
    const mainChat = await findMainChat(ctx.db, args.id);
    if (!mainChat) return null;
    return await firstUserMessagePreview(ctx.db, mainChat._id);
  },
});

/**
 * The status of a work session's record, for the sidebar hover card. Null
 * for a coordinator, preview or Ave session, or without access.
 */
export const recordStatus = authQuery({
  args: { id: v.id("sessions") },
  returns: v.union(taskStatusValidator, v.literal("in_review"), v.null()),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.id);
    if (!session) return null;
    if (!(await hasSessionAccess(ctx.db, session, ctx.userId))) return null;
    const work = asWorkSession(session);
    return work ? displayStatus(work) : null;
  },
});

/**
 * The machine a chat runs on, or would start on. A project's is that of its
 * coordinator chat.
 */
export const machine = authQuery({
  args: { id: v.union(v.id("sessions"), v.id("projects")) },
  returns: v.union(
    v.object({ kind: v.literal("cloud"), provider: sandboxProviderValidator }),
    v.object({
      kind: v.literal("computer"),
      computer: v.union(
        v.object({
          name: v.string(),
          setup: computerFields.setup,
          lastSeenAt: computerFields.lastSeenAt,
        }),
        v.null(),
      ),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || !(await hasChatParentAccess(ctx.db, row, ctx.userId))) return null;
    const session =
      "rawInput" in row ? await findCoordinatorSession(ctx.db, row._id) : row;
    if (session?.computerId !== undefined) {
      const computer = await computerWithReport(ctx.db, session.computerId);
      return {
        kind: "computer" as const,
        computer: computer && {
          name: computer.name,
          setup: computer.setup,
          lastSeenAt: computer.lastSeenAt,
        },
      };
    }
    const current = session?.sandboxId && sandboxProviderOf(session.sandboxId);
    if (current && current !== "computer") {
      return { kind: "cloud" as const, provider: current };
    }
    const repo = await ctx.db.get(row.repoId);
    return {
      kind: "cloud" as const,
      provider: repo?.sandboxProvider ?? DEFAULT_SANDBOX_PROVIDER,
    };
  },
});

const forkLinkValidator = v.object({
  _id: v.id("sessions"),
  title: v.string(),
  numId: v.optional(v.number()),
  repo: linkedFromValidator,
});

async function toForkLink(
  db: DatabaseReader,
  userId: Id<"users">,
  session: Doc<"sessions"> | null,
) {
  const visible = entityVisible(session);
  if (!visible) return null;
  if (!(await hasSessionAccess(db, visible, userId))) return null;
  const repo = await db.get(visible.repoId);
  if (!repo) return null;
  return {
    _id: visible._id,
    title: visible.title,
    numId: visible.numId,
    repo: {
      owner: repo.owner,
      name: repo.name,
      rootDirectory: repo.rootDirectory,
      label: repo.label,
    },
  };
}

export const getForkLinks = authQuery({
  args: { id: v.id("sessions") },
  returns: v.object({
    forkedFrom: v.union(forkLinkValidator, v.null()),
    forks: v.array(forkLinkValidator),
  }),
  handler: async (ctx, args) => {
    const empty = { forkedFrom: null, forks: [] };
    const session = await ctx.db.get(args.id);
    if (!session) return empty;
    if (!(await hasSessionAccess(ctx.db, session, ctx.userId))) {
      return empty;
    }
    const forkedFrom = session.forkedFromSessionId
      ? await toForkLink(
          ctx.db,
          ctx.userId,
          await ctx.db.get(session.forkedFromSessionId),
        )
      : null;
    const children = await ctx.db
      .query("sessions")
      .withIndex("by_forked_from", (q) => q.eq("forkedFromSessionId", args.id))
      .take(20);
    const forks = (
      await Promise.all(
        children.map((child) => toForkLink(ctx.db, ctx.userId, child)),
      )
    ).filter((link) => link !== null);
    return { forkedFrom, forks };
  },
});

export const countActive = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.number(),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return 0;
    const sessions = await readAllPages((cursor) =>
      activeStandaloneSessions(pagedReader(ctx.db), args.repoId)
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    return sessions.length;
  },
});

/** Whether the caller may open the session. */
export const canOpen = authQuery({
  args: { id: v.id("sessions") },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.id);
    return session !== null && (await hasSessionAccess(ctx.db, session, ctx.userId));
  },
});

/**
 * Reads one session, null when missing or not allowed. A deleted one still
 * returns (`deletedAt` set): its page opens read-only, with Restore.
 */
export const get = authQuery({
  args: { id: v.id("sessions") },
  returns: v.union(sessionValidator, v.null()),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.id);
    if (!session) return null;
    if (!(await hasSessionAccess(ctx.db, session, ctx.userId))) return null;
    return session;
  },
});

export async function loadOwnerEntityWithAccess(
  db: DatabaseReader,
  owner: OwnedSessionOwner,
  userId: Id<"users">,
): Promise<OwnerEntity | null> {
  const entity = await loadOwnerEntity(db, owner);
  if (!entity) return null;
  const allowed =
    entity.kind === "work"
      ? await hasTaskAccess(db, entity.session, userId)
      : await hasRepoAccess(db, entity.project.repoId, userId);
  return allowed ? entity : null;
}

export const ownerChatRefValidator = v.object({
  sessionId: v.id("sessions"),
  chatId: v.id("sessionChats"),
});

async function readOwned(
  db: DatabaseReader,
  userId: Id<"users">,
  owner: OwnedSessionOwner,
) {
  const entity = await loadOwnerEntityWithAccess(db, owner, userId);
  if (!entity) return null;
  const [session, found] = await Promise.all([
    entity.kind === "work"
      ? entity.session
      : findCoordinatorSession(db, entity.project._id),
    findWorkChat(db, entity),
  ]);
  return {
    entity,
    session: session ? { sessionId: session._id, chatId: found?.chat._id } : null,
  };
}

const ownedSessionRefValidator = v.object({
  sessionId: v.id("sessions"),
  chatId: v.optional(v.id("sessionChats")),
});

/**
 * The session a task or project works on (its sandbox) and the chat it talks
 * in (the Main chat of its own session), for the owner's chat and sandbox
 * panels. `session` is null until the session exists; `chatId` absent until
 * the chat exists. `ensureOwned`
 * creates both. `chatSeed` is what the chat starts on (`chatSeedSettings`):
 * clients show it until the chat has its own picks; `model` is the one it runs
 * on now. Null when the owner is gone or not visible.
 */
export const getOwnedWithSeed = authQuery({
  args: { owner: ownedSessionOwnerValidator },
  returns: v.union(
    v.object({
      session: v.union(ownedSessionRefValidator, v.null()),
      chatSeed: chatSeedValidator,
      model: aiModelValidator,
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const read = await readOwned(ctx.db, ctx.userId, args.owner);
    if (!read) return null;
    const chatId = read.session?.chatId;
    const [chatSeed, chat] = await Promise.all([
      chatSeedSettings(ctx.db, read.entity),
      chatId !== undefined ? ctx.db.get(chatId) : null,
    ]);
    return {
      session: read.session,
      chatSeed,
      model: normalizeAIModel(chat?.lastModel ?? chatSeed.model),
    };
  },
});

/** Finds the session of a link. A deleted one still returns, as in `get`. */
export const getByNumId = authQuery({
  args: {
    repoId: v.id("githubRepos"),
    numId: v.number(),
  },
  returns: v.union(sessionValidator, v.null()),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return null;
    const session = await ctx.db
      .query("sessions")
      .withIndex("by_repo_and_numId", (q) =>
        q.eq("repoId", args.repoId).eq("numId", args.numId),
      )
      .first();
    if (session && isPrivateToSomeoneElse(session, ctx.userId)) return null;
    return session;
  },
});
