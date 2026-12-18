import { LIST_LIMIT, READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { v } from "convex/values";
import { findLivePullRequestOnBranch } from "../_pullRequests/store";
import { authQuery, hasRepoAccess } from "../functions";
import { internalQuery } from "../_generated/server";
import type { DatabaseReader } from "../_generated/server";
import { filterUnarchived } from "../numId";
import {
  taskProgressValidator,
  taskProgressFields,
} from "../_validators/shapes";
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import {
  projectValidator,
  projectListItemValidator,
} from "./helpers";
import { resolveProjectBranchName } from "../_git/branchNames";
import { resolveProjectBaseBranch } from "../_agentTasks/resolveBaseBranch";
import { unreadLookupForList } from "../chatReads";
import { awaitingAnswerEntityIdsForRepo } from "../_chat/turnProjection";
import { projectRunning, projectStatus } from "@eva/shared/projectStatus";
import { projectDisplayFacts } from "./scheduler";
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

async function readProjectTasks(
  db: DatabaseReader,
  projectId: Id<"projects">,
) {
  return filterUnarchived(
    await readAllPages((cursor) =>
      pagedReader(db)
        .query("agentTasks")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
  );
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

/** Lists the live projects of a repo. */
export const list = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(projectListItemValidator),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return [];
    return toProjectListItems(ctx.db, ctx.userId, args.repoId, false);
  },
});

/**
 * Owners of the live projects in the repo whose coordinator sandbox is awake
 * (active or starting): the rail badge. The client applies the list's "Show all
 * projects" filter (`filterProjectsOwnedBy`), so the badge counts what the
 * list shows.
 */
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

/** Lists the archived projects of a repo, most recently archived first. */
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

/**
 * Every live (or, with `archived`, archived) project of a repo with its
 * status, in one call for the projects list (`projectStatus` over each
 * project's task facts and its Done mark): its stage,
 * task counts by display status, how many tasks need a person, and whether its
 * coordinator runs a turn now (`projectRunning`). Tasks in repos the caller cannot open
 * still count.
 */
export const listStatusesForRepo = authQuery({
  args: { repoId: v.id("githubRepos"), archived: v.optional(v.boolean()) },
  returns: v.array(
    v.object({
      projectId: v.id("projects"),
      stage: v.union(
        v.literal("done"),
        v.literal("in_progress"),
        v.literal("todo"),
      ),
      counts: displayStatusCountsValidator,
      needsYouCount: v.number(),
      running: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return [];
    const projects = await projectsForRepo(ctx.db, args.repoId, args.archived);
    return await Promise.all(
      projects.map(async (project) => {
        const { facts, coordinatorTurnOpen } = await projectDisplayFacts(ctx.db, project);
        const status = projectStatus(facts, project.completedAt);
        return {
          projectId: project._id,
          stage: status.stage,
          counts: status.counts,
          needsYouCount: status.needsYou.length,
          running: projectRunning(coordinatorTurnOpen),
        };
      }),
    );
  },
});

/** Retrieves a project by ID, archived ones too (its page opens read-only). */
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
      replyTriage: v.boolean(),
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
      replyTriage: project.replyTriage === true,
    };
  },
});

/** Resolves a project by per-repo numeric id (URL segment), archived ones too. */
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

/** Returns the number of tasks in a project. */
export const getTaskCount = authQuery({
  args: { projectId: v.id("projects") },
  returns: v.number(),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project || !(await hasRepoAccess(ctx.db, project.repoId, ctx.userId)))
      return 0;
    const tasks = await readProjectTasks(ctx.db, args.projectId);
    return tasks.length;
  },
});

/** Fetches everything the manual Create PR action needs for a project: repo
 * metadata for the GitHub call, branch derivation, and the list of completed
 * tasks to include in the PR body. */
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

    const tasks = await readProjectTasks(ctx.db, args.projectId);
    const completedTasks = tasks
      .filter(
        (t) =>
          t.status === "code_review" ||
          t.status === "business_review" ||
          t.status === "done",
      )
      .sort((a, b) => a.createdAt - b.createdAt)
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

function computeTaskProgress(tasks: Doc<"agentTasks">[]) {
  return {
    total: tasks.length,
    todo: tasks.filter((t) => t.status === "todo").length,
    in_progress: tasks.filter((t) => t.status === "in_progress").length,
    code_review: tasks.filter((t) => t.status === "code_review").length,
    business_review: tasks.filter((t) => t.status === "business_review").length,
    done: tasks.filter((t) => t.status === "done").length,
    cancelled: tasks.filter((t) => t.status === "cancelled").length,
  };
}

/** Returns a breakdown of task counts by status for a project. */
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
    const tasks = await readProjectTasks(ctx.db, args.projectId);
    return computeTaskProgress(tasks);
  },
});

/** Returns task-progress breakdowns for every project in a repo in a single
 *  query, so the timeline can render per-project progress without issuing one
 *  request per row. */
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
        const tasks = await readProjectTasks(ctx.db, project._id);
        return { projectId: project._id, ...computeTaskProgress(tasks) };
      }),
    );
  },
});
