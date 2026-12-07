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
  ownedSessionHref,
  sessionHasOpenTurn,
} from "./addToProject";
import { isStandaloneSession } from "./owner";

const MAX_GROUP_SESSIONS = 20;
const IDLE_RETRY_MS = 30_000;
const IDLE_RETRY_LIMIT = 120;

function oldestFirst(sessions: readonly Doc<"sessions">[]): Doc<"sessions">[] {
  return [...sessions].sort((a, b) => a._creationTime - b._creationTime);
}

export async function createProjectForSessions(
  ctx: MutationCtx,
  params: {
    sessions: readonly Doc<"sessions">[];
    userId: Id<"users">;
    name?: string;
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
    });
    movable.sort((a, b) => a.session._creationTime - b.session._creationTime);
    for (const { session, creator } of movable) {
      await moveSessionIntoProject(ctx, { session, project, creator });
    }
    return {
      projectId: project._id,
      href: await ownedSessionHref(ctx.db, {
        kind: "project",
        projectId: project._id,
      }),
    };
  },
});

async function projectOfOwner(
  ctx: MutationCtx,
  owner: Doc<"sessions">["owner"],
): Promise<Doc<"projects"> | null> {
  if (owner.kind === "project") return await ctx.db.get(owner.projectId);
  if (owner.kind !== "task") return null;
  const task = await ctx.db.get(owner.taskId);
  if (!task?.projectId) return null;
  return await ctx.db.get(task.projectId);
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
  const sourceProject = await projectOfOwner(ctx, params.source.owner);
  if (sourceProject && !isEntityArchived(sourceProject)) {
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
  });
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
    if (!isStandaloneSession(session)) return null;
    if (isEntityDeleted(session) || session.archive !== undefined) return null;
    if (await sessionHasOpenTurn(ctx, session._id)) {
      if (args.attempt >= IDLE_RETRY_LIMIT) return null;
      await ctx.scheduler.runAfter(
        IDLE_RETRY_MS,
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
    return null;
  },
});

export async function convertSessionGroup(
  ctx: MutationCtx,
  group: Doc<"sessionGroups">,
): Promise<{ projectId: Id<"projects"> | null; moved: number; deferred: number }> {
  const members = await ctx.db
    .query("sessions")
    .withIndex("by_session_group", (q) => q.eq("sessionGroupId", group._id))
    .take(MAX_GROUP_SESSIONS * 5);
  const live = oldestFirst(
    members.filter(
      (session) =>
        isStandaloneSession(session) &&
        !isEntityDeleted(session) &&
        session.archive === undefined,
    ),
  );
  let projectId: Id<"projects"> | null = null;
  let moved = 0;
  let deferred = 0;
  if (live.length >= 2) {
    const project = await createProjectForSessions(ctx, {
      sessions: live,
      userId: group.createdBy,
      name: group.name,
    });
    projectId = project._id;
    const busy = await Promise.all(
      live.map((session) => sessionHasOpenTurn(ctx, session._id)),
    );
    for (const [index, session] of live.entries()) {
      if (busy[index]) {
        deferred += 1;
        await ctx.scheduler.runAfter(
          IDLE_RETRY_MS,
          internal._sessions.groupIntoProject.addSessionWhenIdle,
          { sessionId: session._id, projectId: project._id, attempt: 0 },
        );
        continue;
      }
      moved += 1;
      await moveSessionIntoProject(ctx, {
        session,
        project,
        creator: session.createdBy ?? session.userId,
      });
    }
  }
  await Promise.all(
    members.map(async (member) => {
      const fresh = await ctx.db.get(member._id);
      if (fresh?.sessionGroupId !== undefined) {
        await ctx.db.patch(member._id, { sessionGroupId: undefined });
      }
    }),
  );
  await ctx.db.delete(group._id);
  return { projectId, moved, deferred };
}
