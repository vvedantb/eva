import { reopenProject } from "./completion";
import { findPrimaryPullRequest } from "../_pullRequests/store";
import { ConvexError, v } from "convex/values";
import { tokenizedToDisplayText } from "@eva/shared";
import { initialTitle, scheduleGeneratedTitle } from "../_shared/ownerTitle";
import { sendOwnerChatMessage } from "../_sessions/execution";
import { aiModelValidator, priorityValidator } from "../validators";
import { setWorkChatModel } from "../_agentTasks/taskChatSeed";
import { assertMaxOpusTasks } from "./modelBudget";
import {
  assertProjectNotArchived,
  authMutation,
  hasRepoAccess,
  getProjectWithAccess,
  onProjectTasksChanged,
  taskRunPending,
} from "../functions";
import { listProjectTasks, taskLabel } from "./scheduler";
import { allocateNumId } from "../numId";
import {
  mirrorOwnerIntoSession,
  syncProjectSession,
  syncProjectSessionBranch,
} from "../_sessions/ownedSession";
import { schedulePrTitleSync } from "../_github/prTitleSync";
import { cancelProjectSchedules } from "./scheduledTasks";
import { ensureProjectBranchLater, startProjectBranch } from "./projectBranch";

/**
 * Creates a new project from one prompt. It plans in its coordinator chat
 * (decision 1): no interview, no spec. Child-task PRs target its project
 * branch (`startProjectBranch`). `rawInput` (the
 * prompt, with mention tokens) becomes the description as display text: the
 * project context every coordinator and child task turn carries
 * (`projectBriefBlock`). The title is the prompt's first line until a
 * generated one replaces it (`_shared/ownerTitle.ts`). With `run` ("Save and
 * Run") the prompt is also the first message in the coordinator chat; without
 * it nothing is sent. The client opens the project either way.
 */
export const create = authMutation({
  args: {
    repoId: v.id("githubRepos"),
    rawInput: v.string(),
    baseBranch: v.optional(v.string()),
    priority: v.optional(priorityValidator),
    run: v.optional(v.boolean()),
  },
  returns: v.id("projects"),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) {
      throw new Error("Not authorized");
    }
    const prompt = args.rawInput.trim();
    const { title } = initialTitle(undefined, prompt);
    const numId = await allocateNumId(ctx.db, args.repoId, "projects");
    const projectId = await ctx.db.insert("projects", {
      repoId: args.repoId,
      userId: ctx.userId,
      title,
      rawInput: prompt,
      description: tokenizedToDisplayText(prompt),
      baseBranch: args.baseBranch,
      projectStartDate: Date.now(),
      priority: args.priority,
      numId,
    });
    await startProjectBranch(ctx, projectId);
    await scheduleGeneratedTitle(ctx, { kind: "project", projectId }, prompt, title);
    if (args.run) {
      const project = await ctx.db.get(projectId);
      if (!project) throw new Error("Project not found");
      await sendOwnerChatMessage(ctx, {
        entity: { kind: "project", project },
        userId: ctx.userId,
        content: prompt,
      });
    }
    return projectId;
  },
});

/** Updates editable fields on a project. */
export const update = authMutation({
  args: {
    id: v.id("projects"),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    branchName: v.optional(v.string()),
    priority: v.optional(v.union(priorityValidator, v.null())),
    projectLead: v.optional(v.union(v.id("users"), v.null())),
    members: v.optional(v.array(v.id("users"))),
    projectStartDate: v.optional(v.number()),
    projectEndDate: v.optional(v.number()),
    tags: v.optional(v.array(v.string())),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const project = await getProjectWithAccess(
      ctx.db,
      args.id,
      ctx.userId,
    );
    assertProjectNotArchived(project);
    const {
      id: _projectId,
      projectLead,
      priority,
      ...fields
    } = args;
    void _projectId;
    const updates: Record<
      string,
      string | number | boolean | Array<string> | undefined
    > = {};
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined) updates[key] = value;
    }
    if (projectLead !== undefined)
      updates.projectLead = projectLead ?? undefined;
    if (priority !== undefined) updates.priority = priority ?? undefined;
    if (Object.keys(updates).length > 0) {
      await ctx.db.patch(args.id, updates);
    }
    const edited = await ctx.db.get(args.id);
    if (edited) {
      await mirrorOwnerIntoSession(ctx, { kind: "project", project: edited });
      await syncProjectSessionBranch(ctx, args.id);
      if (edited.branchName !== project.branchName) {
        await ensureProjectBranchLater(ctx, edited);
      }
    }
    if (args.title !== undefined && args.title !== project.title) {
      const primaryPr = await findPrimaryPullRequest(ctx.db, {
        kind: "project",
        projectId: project._id,
      });
      if (primaryPr) {
        await schedulePrTitleSync(ctx, {
          repoId: primaryPr.repoId,
          prUrl: primaryPr.prUrl,
          title: args.title,
        });
      }
    }
    return null;
  },
});

/**
 * Sets the project's model budget from its fields: Eva's model (written on
 * her chat, the one place it lives, as her composer picker does), the
 * default task model a child task's chat starts on, and the Opus cap. Each
 * absent arg stays. A changed task model or cap reruns the scheduler, so a
 * task that waited for an Opus slot starts when the cap rises.
 */
export const setModelBudget = authMutation({
  args: {
    id: v.id("projects"),
    coordinatorModel: v.optional(aiModelValidator),
    taskModel: v.optional(aiModelValidator),
    maxOpusTasks: v.optional(v.number()),
    replyTriage: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const project = await getProjectWithAccess(ctx.db, args.id, ctx.userId);
    assertProjectNotArchived(project);
    if (args.maxOpusTasks !== undefined) assertMaxOpusTasks(args.maxOpusTasks);
    if (args.coordinatorModel !== undefined) {
      await setWorkChatModel(
        ctx,
        { kind: "project", project },
        args.coordinatorModel,
      );
    }
    if (args.replyTriage !== undefined) {
      await ctx.db.patch(args.id, {
        replyTriage: args.replyTriage ? true : undefined,
      });
    }
    if (args.taskModel === undefined && args.maxOpusTasks === undefined) {
      return null;
    }
    await ctx.db.patch(args.id, {
      ...(args.taskModel !== undefined ? { taskModel: args.taskModel } : {}),
      ...(args.maxOpusTasks !== undefined
        ? { maxOpusTasks: args.maxOpusTasks }
        : {}),
    });
    await onProjectTasksChanged(ctx, args.id);
    return null;
  },
});

/**
 * The Details tab's "Use project branch": moves an older project (created
 * before project branches) to its own branch (`startProjectBranch`).
 */
export const switchToProjectBranch = authMutation({
  args: { id: v.id("projects") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const project = await getProjectWithAccess(ctx.db, args.id, ctx.userId);
    assertProjectNotArchived(project);
    await startProjectBranch(ctx, project._id);
    return null;
  },
});

/**
 * Archives a project as one unit: its tasks stay in it, the coordinator
 * session retires and the scheduler skips it. Hidden from lists; its page
 * still opens read-only. Refused while one of its tasks runs.
 */
export const archive = authMutation({
  args: { id: v.id("projects") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const project = await getProjectWithAccess(ctx.db, args.id, ctx.userId);
    if (project.archivedAt !== undefined) return null;
    for (const task of await listProjectTasks(ctx.db, args.id)) {
      if (task.status === "in_progress" || (await taskRunPending(ctx.db, task))) {
        throw new ConvexError(
          `Task ${taskLabel(task)} is running. Stop it or wait for it to end, then archive the project.`,
        );
      }
    }
    await cancelProjectSchedules(ctx, args.id);
    await ctx.db.patch(args.id, { archivedAt: Date.now() });
    await syncProjectSession(ctx, args.id);
    return null;
  },
});

/**
 * Marks a project Done, or reopens it (`completed: false`). Only a person
 * marks a project Done (`projectStage`); a new task reopens it. Done retires
 * the coordinator session as Delete does (`syncProjectSession`). Both
 * cancel the project's scheduled tasks.
 */
export const setCompleted = authMutation({
  args: { id: v.id("projects"), completed: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const project = await getProjectWithAccess(ctx.db, args.id, ctx.userId);
    assertProjectNotArchived(project);
    if (!args.completed) {
      await reopenProject(ctx, args.id);
    } else if (project.completedAt === undefined) {
      await cancelProjectSchedules(ctx, args.id);
      await ctx.db.patch(args.id, { completedAt: Date.now() });
      await syncProjectSession(ctx, args.id);
    }
    return null;
  },
});

/** Brings an archived project back with its tasks and coordinator session. */
export const unarchive = authMutation({
  args: { id: v.id("projects") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const project = await getProjectWithAccess(ctx.db, args.id, ctx.userId);
    if (project.archivedAt === undefined) return null;
    await ctx.db.patch(args.id, { archivedAt: undefined });
    await syncProjectSession(ctx, args.id);
    await onProjectTasksChanged(ctx, args.id);
    return null;
  },
});
