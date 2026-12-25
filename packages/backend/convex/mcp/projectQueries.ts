import { v, type Infer } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import type { DatabaseReader } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { getProjectWithAccess, normalizeIdOrThrow } from "../functions";
import { loadSessionChat } from "../_sessionChats/helpers";
import { coordinatorProjectId, loadWorkSession, asWorkSession } from "../_sessions/record";
import { loadProjectTaskRows } from "../_projects/taskTable";
import { projectTaskRowValidator } from "../_validators/projectTasks";
import { upsertProjectSummary } from "../_projects/summary";
import { addProjectEstimate } from "../_projects/ledger";
import { takeMatching } from "../_shared/takeMatching";
import { pagedReader } from "../_shared/readLimits";

const callerOwnerValidator = v.union(
  v.object({ kind: v.literal("project"), projectId: v.string() }),
  v.object({ kind: v.literal("ave"), threadId: v.string() }),
  v.object({
    kind: v.literal("session"),
    sessionId: v.string(),
    projectId: v.optional(v.string()),
  }),
);

type CallerOwner = Infer<typeof callerOwnerValidator>;

export const resolveCallerOwner = internalQuery({
  args: {
    entityId: v.optional(v.string()),
    chatId: v.optional(v.string()),
  },
  returns: v.union(callerOwnerValidator, v.null()),
  handler: async (ctx, args): Promise<CallerOwner | null> => {
    const chatId = args.chatId
      ? ctx.db.normalizeId("sessionChats", args.chatId)
      : null;
    if (chatId) {
      const context = await loadSessionChat(ctx.db, chatId);
      if (!context) return null;
      return await sessionCallerOwner(ctx.db, context.session);
    }
    if (args.entityId === undefined) return null;
    const sessionId = ctx.db.normalizeId("sessions", args.entityId);
    const session = sessionId ? await ctx.db.get(sessionId) : null;
    return session ? await sessionCallerOwner(ctx.db, session) : null;
  },
});

async function sessionCallerOwner(
  db: DatabaseReader,
  session: Doc<"sessions">,
): Promise<CallerOwner | null> {
  const coordinatorOf = coordinatorProjectId(session);
  if (coordinatorOf !== undefined) {
    return { kind: "project", projectId: String(coordinatorOf) };
  }
  if (session.aveThreadOf !== undefined) {
    const thread = await db.get(session.aveThreadOf);
    return thread && thread.archivedAt === undefined
      ? { kind: "ave", threadId: String(session.aveThreadOf) }
      : null;
  }
  const work = asWorkSession(session);
  if (!work) return null;
  return {
    kind: "session",
    sessionId: String(work._id),
    ...(work.projectId === undefined
      ? {}
      : { projectId: String(work.projectId) }),
  };
}

export const projectNumId = internalQuery({
  args: { projectId: v.string() },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, args) => {
    const projectId = ctx.db.normalizeId("projects", args.projectId);
    const project = projectId ? await ctx.db.get(projectId) : null;
    return project?.numId ?? null;
  },
});

export const projectSessionTable = internalQuery({
  args: { projectId: v.string(), userId: v.string() },
  returns: v.array(projectTaskRowValidator),
  handler: async (ctx, args) => {
    const userId = normalizeIdOrThrow(ctx.db, "users", args.userId, "User");
    const project = await getProjectWithAccess(
      ctx.db,
      normalizeIdOrThrow(ctx.db, "projects", args.projectId, "Project"),
      userId,
    );
    return await loadProjectTaskRows(ctx.db, project, userId);
  },
});

export const projectSessionByNumber = internalQuery({
  args: { projectId: v.string(), sessionNumber: v.number() },
  returns: v.union(
    v.object({ kind: v.literal("found"), sessionId: v.id("sessions") }),
    v.object({ kind: v.literal("missing") }),
    v.object({ kind: v.literal("ambiguous") }),
  ),
  handler: async (ctx, args) => {
    const projectId = ctx.db.normalizeId("projects", args.projectId);
    if (!projectId) return { kind: "missing" as const };
    const matches = await takeMatching(
      (cursor, numItems) =>
        pagedReader(ctx.db)
          .query("sessions")
          .withIndex("by_project_workStatus_deleted_retries", (q) =>
            q.eq("projectId", projectId),
          )
          .paginate({ cursor, numItems }),
      (row) => row.numId === args.sessionNumber && row.deletedAt === undefined,
      2,
    );
    const [only] = matches;
    if (only === undefined) return { kind: "missing" as const };
    if (matches.length > 1) return { kind: "ambiguous" as const };
    return { kind: "found" as const, sessionId: only._id };
  },
});

export const sessionNumber = internalQuery({
  args: { sessionId: v.string() },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, args) => {
    const sessionId = ctx.db.normalizeId("sessions", args.sessionId);
    const session = sessionId ? await ctx.db.get(sessionId) : null;
    return session?.numId ?? null;
  },
});

export const sessionProjectId = internalQuery({
  args: { sessionId: v.string() },
  returns: v.union(v.id("projects"), v.null()),
  handler: async (ctx, args) => {
    const sessionId = ctx.db.normalizeId("sessions", args.sessionId);
    const session = sessionId ? await loadWorkSession(ctx.db, sessionId) : null;
    return session?.projectId ?? null;
  },
});

export const rowSourceScope = internalQuery({
  args: {
    table: v.union(v.literal("docs"), v.literal("artifacts")),
    id: v.string(),
  },
  returns: v.object({
    projectId: v.optional(v.id("projects")),
    sessionId: v.optional(v.id("sessions")),
  }),
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId(args.table, args.id);
    const row = id ? await ctx.db.get(id) : null;
    if (!row) return {};
    const sessionId = row.sourceSessionId;
    const session = sessionId ? await loadWorkSession(ctx.db, sessionId) : null;
    const projectId = row.sourceProjectId ?? session?.projectId;
    return {
      ...(projectId !== undefined ? { projectId } : {}),
      ...(sessionId !== undefined ? { sessionId } : {}),
    };
  },
});

export const updateProjectSummary = internalMutation({
  args: {
    projectId: v.string(),
    userId: v.string(),
    markdown: v.string(),
    headline: v.string(),
    now: v.string(),
    upNext: v.array(v.string()),
  },
  returns: v.id("docs"),
  handler: async (ctx, args) => {
    const project = await getProjectWithAccess(
      ctx.db,
      normalizeIdOrThrow(ctx.db, "projects", args.projectId, "Project"),
      normalizeIdOrThrow(ctx.db, "users", args.userId, "User"),
    );
    if (!args.markdown.trim()) throw new Error("The summary cannot be empty.");
    const headline = args.headline.trim();
    const now = args.now.trim();
    if (!headline || !now) {
      throw new Error("headline and now cannot be empty.");
    }
    await ctx.db.patch(project._id, {
      ledgerStatus: {
        headline,
        now,
        upNext: args.upNext.map((item) => item.trim()).filter(Boolean),
        updatedAt: Date.now(),
      },
    });
    return await upsertProjectSummary(ctx, project._id, args.markdown);
  },
});

export const updateProjectEstimate = internalMutation({
  args: {
    projectId: v.string(),
    userId: v.string(),
    minHoursLeft: v.number(),
    maxHoursLeft: v.number(),
    reason: v.string(),
  },
  returns: v.object({ earliestAt: v.number(), latestAt: v.number() }),
  handler: async (ctx, args) => {
    const project = await getProjectWithAccess(
      ctx.db,
      normalizeIdOrThrow(ctx.db, "projects", args.projectId, "Project"),
      normalizeIdOrThrow(ctx.db, "users", args.userId, "User"),
    );
    return await addProjectEstimate(ctx, project._id, args);
  },
});
