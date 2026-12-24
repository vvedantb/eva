import { boardColumn, reviewAskFor, type BoardColumn } from "@eva/shared/taskMeta";
import { LIST_LIMIT } from "../_shared/readLimits";
import { v } from "convex/values";
import { findLivePullRequestOnBranch } from "../_pullRequests/store";
import { authQuery, hasRepoAccess } from "../functions";
import { internalQuery } from "../_generated/server";
import { filterUnarchived } from "../numId";
import {
  taskProgressValidator,
  taskProgressFields,
} from "../_validators/shapes";
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Id } from "../_generated/dataModel";
import {
  projectValidator,
  projectListItemValidator,
} from "./helpers";
import { resolveProjectBranchName } from "../_git/branchNames";
import { resolveProjectBaseBranch } from "../_agentTasks/resolveBaseBranch";
import { unreadLookupForList } from "../chatReads";
import { awaitingAnswerEntityIdsForRepo } from "../_chat/turnProjection";
import { projectRunning, projectStatus } from "@eva/shared/projectStatus";
import { listProjectTasks, projectDisplayFacts } from "./scheduler";
import type { WorkSession } from "../_sessions/record";
import { projectChatReview } from "../_sessions/review";
import { projectStageValidator } from "../_validators/enums";
import { workReviewValidator } from "../_validators/tableFields";
import {
  chatSeedSettings,
  liveOwnedSessionStatuses,
  projectSandboxStatus,
  type OwnerEntity,
} from "../_sessions/ownedSession";
import { findWorkChat } from "../_sessions/ownerState";
import { aiModelValidator, normalizeAIModel } from "../validators";
import { projectMaxOpusTasks, projectTaskModel } from "./modelBudget";

function projectsForRepo(
  db: GenericDatabaseReader<DataModel>,
  repoId: Id<"githubRepos">,
  archived = false,
) {
  const query = db.query("projects").withIndex("by_repo_and_archived", (q) =>
    archived
      ? q.eq("repoId", repoId).gte("archivedAt", 0)
      : q.eq("repoId", repoId).eq("archivedAt", undefined),
  );
  return archived
    ? query.order("desc").take(LIST_LIMIT)
    : query.take(LIST_LIMIT);
}

async function toProjectListItems(
  db: GenericDatabaseReader<DataModel>,
  userId: Id<"users">,
  repoId: Id<"githubRepos">,
  archived: boolean,
) {
  const [projects, awaitingAnswerIds] = await Promise.all([
    projectsForRepo(db, repoId, archived),
    awaitingAnswerEntityIdsForRepo(db, repoId),
  ]);
  const hasUnread = await unreadLookupForList(
    db,
    userId,
    repoId,
    projects.length,
  );
  return await Promise.all(
    projects.map(async (project) => ({
      ...project,
      sandboxStatus: await projectSandboxStatus(db, project),
      hasUnread: await hasUnread(project),
      isAwaitingAnswer: awaitingAnswerIds.has(String(project._id)),
    })),
  );
}

export const list = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(projectListItemValidator),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return [];
    return toProjectListItems(ctx.db, ctx.userId, args.repoId, false);
  },
});

export const listAwakeProjectOwners = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(
    v.object({
      userId: v.id("users"),
      projectLead: v.optional(v.id("users")),
    }),
  ),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return [];
    const sessionStatuses = await liveOwnedSessionStatuses(
      ctx.db,
      [args.repoId],
      "project",
    );
    const awakeProjects = await Promise.all(
      [...sessionStatuses]
        .filter(([, status]) => status === "active" || status === "starting")
        .map(([projectId]) => {
          const id = ctx.db.normalizeId("projects", projectId);
          return id ? ctx.db.get(id) : null;
        }),
    );
    return filterUnarchived(
      awakeProjects.filter((project) => project !== null),
    ).map(({ userId, projectLead }) => ({ userId, projectLead }));
  },
});

export const listArchived = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(projectListItemValidator),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return [];
    return toProjectListItems(ctx.db, ctx.userId, args.repoId, true);
  },
});

const displayStatusCountsValidator = v.object({
  working: v.number(),
  blocked: v.number(),
  idle: v.number(),
  archived: v.number(),
});

export const listStatusesForRepo = authQuery({
  args: { repoId: v.id("githubRepos"), archived: v.optional(v.boolean()) },
  returns: v.array(
    v.object({
      projectId: v.id("projects"),
      stage: projectStageValidator,
      counts: displayStatusCountsValidator,
      needsYouCount: v.number(),
      running: v.boolean(),
      review: v.optional(workReviewValidator),
      asksYou: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return [];
    const projects = await projectsForRepo(ctx.db, args.repoId, args.archived);
    return await Promise.all(
      projects.map(async (project) => {
        const { facts, review, coordinatorTurnOpen } = await projectDisplayFacts(ctx.db, project);
        const status = projectStatus(facts, {
          completedAt: project.completedAt,
          waitsOnPerson: review !== undefined,
        });
        return {
          projectId: project._id,
          stage: status.stage,
          counts: status.counts,
          needsYouCount: status.needsYou.length,
          running: projectRunning(coordinatorTurnOpen),
          ...(review !== undefined ? { review } : {}),
          asksYou: reviewAskFor(review, ctx.userId) !== undefined,
        };
      }),
    );
  },
});

export const get = authQuery({
  args: { id: v.id("projects") },
  returns: v.union(projectValidator, v.null()),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.id);
    if (!project) {
      return null;
    }
    if (!(await hasRepoAccess(ctx.db, project.repoId, ctx.userId))) return null;
    return project;
  },
});

/** True while a mentioned person owes a reply in the project's own chat. */
export const waitsOnPerson = authQuery({
  args: { id: v.id("projects") },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.id);
    if (!project || !(await hasRepoAccess(ctx.db, project.repoId, ctx.userId))) return false;
    return (await projectChatReview(ctx, args.id)) !== undefined;
  },
});

/**
 * The project's model budget as its fields show it: Eva's model (her chat's,
 * or the model her chat will start on), the default task model and the Opus
 * cap, each with its default applied. Null without access.
 */
export const getModelBudget = authQuery({
  args: { id: v.id("projects") },
  returns: v.union(
    v.object({
      coordinatorModel: aiModelValidator,
      taskModel: aiModelValidator,
      maxOpusTasks: v.number(),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.id);
    if (!project) return null;
    if (!(await hasRepoAccess(ctx.db, project.repoId, ctx.userId))) return null;
    const entity: OwnerEntity = { kind: "project", project };
    const eva = await findWorkChat(ctx.db, entity);
    const coordinatorModel =
      eva?.chat.lastModel ?? (await chatSeedSettings(ctx.db, entity)).model;
    return {
      coordinatorModel: normalizeAIModel(coordinatorModel),
      taskModel: projectTaskModel(project),
      maxOpusTasks: projectMaxOpusTasks(project),
    };
  },
});

export const getByNumId = authQuery({
  args: {
    repoId: v.id("githubRepos"),
    numId: v.number(),
  },
  returns: v.union(projectValidator, v.null()),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return null;
    const project = await ctx.db
      .query("projects")
      .withIndex("by_repo_and_numId", (q) =>
        q.eq("repoId", args.repoId).eq("numId", args.numId),
      )
      .first();
    return project;
  },
});

export const getTaskCount = authQuery({
  args: { projectId: v.id("projects") },
  returns: v.number(),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project || !(await hasRepoAccess(ctx.db, project.repoId, ctx.userId)))
      return 0;
    const sessions = await listProjectTasks(ctx.db, args.projectId);
    return sessions.length;
  },
});

export const getProjectPrCreationData = internalQuery({
  args: {
    projectId: v.id("projects"),
  },
  returns: v.object({
    repoId: v.id("githubRepos"),
    installationId: v.number(),
    repoOwner: v.string(),
    repoName: v.string(),
    branchName: v.string(),
    baseBranch: v.string(),
    projectTitle: v.string(),
    projectDescription: v.optional(v.string()),
    rootDirectory: v.string(),
    existingPrUrl: v.union(v.string(), v.null()),
    completedTasks: v.array(
      v.object({
        title: v.string(),
        description: v.optional(v.string()),
      }),
    ),
  }),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");

    const repo = await ctx.db.get(project.repoId);
    if (!repo) throw new Error("Repository not found");

    const branchName = resolveProjectBranchName(args.projectId, project);

    const sessions = await listProjectTasks(ctx.db, args.projectId);
    const completedTasks = sessions
      .filter(
        (t) =>
          t.workStatus === "done" ||
          (t.workStatus === "in_progress" && t.prState !== undefined),
      )
      .sort((a, b) => (a.createdAt ?? a._creationTime) - (b.createdAt ?? b._creationTime))
      .map((t) => ({ title: t.title, description: t.description }));

    return {
      repoId: repo._id,
      installationId: repo.installationId,
      repoOwner: repo.owner,
      repoName: repo.name,
      branchName,
      baseBranch: resolveProjectBaseBranch(project, repo),
      projectTitle: project.title,
      projectDescription: project.description,
      rootDirectory: repo.rootDirectory ?? "",
      existingPrUrl:
        (await findLivePullRequestOnBranch(ctx.db, project.repoId, branchName))
          ?.prUrl ?? null,
      completedTasks,
    };
  },
});

function computeTaskProgress(sessions: readonly WorkSession[]) {
  const count = (column: BoardColumn) =>
    sessions.filter((session) => boardColumn(session) === column).length;
  return {
    total: sessions.length,
    todo: count("todo"),
    in_progress: count("in_progress"),
    in_review: count("in_review"),
    done: count("done"),
  };
}

export const getTaskProgress = authQuery({
  args: { projectId: v.id("projects") },
  returns: taskProgressValidator,
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (
      !project ||
      !(await hasRepoAccess(ctx.db, project.repoId, ctx.userId))
    ) {
      return computeTaskProgress([]);
    }
    return computeTaskProgress(await listProjectTasks(ctx.db, args.projectId));
  },
});

export const listTaskProgress = authQuery({
  args: { repoId: v.id("githubRepos"), archived: v.optional(v.boolean()) },
  returns: v.array(
    v.object({ projectId: v.id("projects"), ...taskProgressFields }),
  ),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return [];
    const projects = await projectsForRepo(ctx.db, args.repoId, args.archived);
    return await Promise.all(
      projects.map(async (project) => {
        const sessions = await listProjectTasks(ctx.db, project._id);
        return { projectId: project._id, ...computeTaskProgress(sessions) };
      }),
    );
  },
});
