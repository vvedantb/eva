import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import {
  internalMutation,
  type MutationCtx,
} from "../_generated/server";
import { authMutation, getSessionWithAccess } from "../functions";
import { allocateNumId, isEntityArchived, isEntityDeleted } from "../numId";
import {
  assertSessionMovable,
  moveSessionIntoProject,
  projectPageHref,
  sessionHasOpenTurn,
} from "./addToProject";
import { isStandaloneSession } from "./owner";
import { coordinatorProjectId, asWorkSession } from "./record";

const MAX_GROUP_SESSIONS = 20;
const IDLE_RETRY_MS = 30_000;
const IDLE_QUICK_RETRIES = 120;
const IDLE_SLOW_RETRY_MS = 5 * 60_000;

function oldestFirst(sessions: readonly Doc<"sessions">[]): Doc<"sessions">[] {
  return [...sessions].sort((a, b) => a._creationTime - b._creationTime);
}

export async function createProjectForSessions(
  ctx: MutationCtx,
  params: {
    sessions: readonly Doc<"sessions">[];
    userId: Id<"users">;
    name?: string;
    personal: true | undefined;
  },
): Promise<Doc<"projects">> {
  const [home] = oldestFirst(params.sessions);
  if (!home) throw new Error("Group at least one session.");
  const title = params.name?.trim() || home.title;
  const rawInput = params.sessions.map((session) => session.title).join("\n");
  const numId = await allocateNumId(ctx.db, home.repoId, "projects");
  const projectId = await ctx.db.insert("projects", {
    repoId: home.repoId,
    userId: params.userId,
    personal: params.personal,
    title,
    rawInput,
    description: rawInput,
    projectStartDate: Date.now(),
    numId,
  });
  const project = await ctx.db.get(projectId);
  if (!project) throw new Error("Project not found");
  return project;
}

export const groupIntoProject = authMutation({
  args: { sessionIds: v.array(v.id("sessions")) },
  returns: v.object({
    projectId: v.id("projects"),
    href: v.union(v.string(), v.null()),
  }),
  handler: async (ctx, args) => {
    const ids = [...new Set(args.sessionIds)];
    if (ids.length < 2) throw new Error("Pick at least two sessions.");
    if (ids.length > MAX_GROUP_SESSIONS) {
      throw new Error(`Group at most ${MAX_GROUP_SESSIONS} sessions at once.`);
    }
    const sessions = await Promise.all(
      ids.map((id) => getSessionWithAccess(ctx.db, id, ctx.userId)),
    );
    const [movable, running] = await Promise.all([
      Promise.all(
        sessions.map(async (session) => ({
          session,
          creator: await assertSessionMovable(ctx, session, ctx.userId),
        })),
      ),
      Promise.all(
        sessions.map((session) => sessionHasOpenTurn(ctx, session._id)),
      ),
    ]);
    if (running.some(Boolean)) {
      throw new Error("Stop the running replies first, then group the sessions.");
    }
    const project = await createProjectForSessions(ctx, {
      sessions,
      userId: ctx.userId,
      personal: sessions.every((session) => session.personal) ? true : undefined,
    });
    movable.sort((a, b) => a.session._creationTime - b.session._creationTime);
    for (const { session, creator } of movable) {
      await moveSessionIntoProject(ctx, { session, project, creator });
    }
    return {
      projectId: project._id,
      href: await projectPageHref(ctx.db, project._id),
    };
  },
});

async function projectOfSession(
  ctx: MutationCtx,
  session: Doc<"sessions">,
): Promise<Doc<"projects"> | null> {
  const projectId =
    coordinatorProjectId(session) ?? asWorkSession(session)?.projectId;
  return projectId === undefined ? null : await ctx.db.get(projectId);
}

async function ownedOrReservedProject(
  ctx: MutationCtx,
  source: Doc<"sessions">,
): Promise<Doc<"projects"> | null> {
  const owned = await projectOfSession(ctx, source);
  if (owned && !isEntityArchived(owned)) return owned;
  if (source.groupingProjectId === undefined) return null;
  const reserved = await ctx.db.get(source.groupingProjectId);
  if (!reserved || isEntityArchived(reserved)) return null;
  return reserved;
}

async function reserveProjectForLaterSpawns(
  ctx: MutationCtx,
  midTurnSource: Doc<"sessions">,
  project: Doc<"projects">,
): Promise<void> {
  await ctx.db.patch(midTurnSource._id, { groupingProjectId: project._id });
}

export async function groupSpawnedSession(
  ctx: MutationCtx,
  params: {
    source: Doc<"sessions">;
    spawnedId: Id<"sessions">;
    userId: Id<"users">;
  },
): Promise<void> {
  const spawned = await ctx.db.get(params.spawnedId);
  if (!spawned) return;
  const sourceProject = await ownedOrReservedProject(ctx, params.source);
  if (sourceProject) {
    await moveSessionIntoProject(ctx, {
      session: spawned,
      project: sourceProject,
      creator: params.userId,
    });
    return;
  }
  if (!isStandaloneSession(params.source)) return;
  if (isEntityDeleted(params.source) || params.source.archive !== undefined) {
    return;
  }
  const project = await createProjectForSessions(ctx, {
    sessions: [params.source, spawned],
    userId: params.userId,
    personal: params.source.personal,
  });
  await reserveProjectForLaterSpawns(ctx, params.source, project);
  await moveSessionIntoProject(ctx, {
    session: spawned,
    project,
    creator: params.userId,
  });
  await ctx.scheduler.runAfter(
    0,
    internal._sessions.groupIntoProject.addSessionWhenIdle,
    { sessionId: params.source._id, projectId: project._id, attempt: 0 },
  );
}

export const addSessionWhenIdle = internalMutation({
  args: {
    sessionId: v.id("sessions"),
    projectId: v.id("projects"),
    attempt: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const [session, project] = await Promise.all([
      ctx.db.get(args.sessionId),
      ctx.db.get(args.projectId),
    ]);
    if (!session || !project || isEntityArchived(project)) return null;
    if (!isStandaloneSession(session)) {
      if (session.groupingProjectId !== undefined) {
        await ctx.db.patch(session._id, { groupingProjectId: undefined });
      }
      return null;
    }
    if (isEntityDeleted(session) || session.archive !== undefined) return null;
    if (await sessionHasOpenTurn(ctx, session._id)) {
      await ctx.scheduler.runAfter(
        args.attempt < IDLE_QUICK_RETRIES ? IDLE_RETRY_MS : IDLE_SLOW_RETRY_MS,
        internal._sessions.groupIntoProject.addSessionWhenIdle,
        { ...args, attempt: args.attempt + 1 },
      );
      return null;
    }
    await moveSessionIntoProject(ctx, {
      session,
      project,
      creator: session.createdBy ?? session.userId,
    });
    await ctx.db.patch(args.sessionId, { groupingProjectId: undefined });
    return null;
  },
});
