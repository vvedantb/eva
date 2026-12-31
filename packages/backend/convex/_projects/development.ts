import { patchTaskState } from "../_agentTasks/closeTimes";
import { v } from "convex/values";
import { insertProject } from "../_chatSource/projectSessions";
import {
  authMutation,
  getRepoWithAccess,
  onProjectTasksChanged,
} from "../functions";
import { allocateNumId } from "../numId";
import { FALLBACK_GIT_BASE_BRANCH } from "@eva/shared";
import { loadWorkSession } from "../_sessions/record";

export const createFromTasks = authMutation({
  args: {
    repoId: v.id("githubRepos"),
    title: v.string(),
    sessionIds: v.array(v.id("sessions")),
  },
  returns: v.id("projects"),
  handler: async (ctx, args) => {
    if (args.sessionIds.length === 0) {
      throw new Error("At least one task is required");
    }
    const repo = await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
    const sessions = await Promise.all(
      args.sessionIds.map((id) => loadWorkSession(ctx.db, id)),
    );
    if (sessions.some((session) => session !== null && session.repoId !== args.repoId)) {
      throw new Error("Tasks must belong to this repository");
    }
    const projectNumId = await allocateNumId(ctx.db, args.repoId, "projects");
    const projectId = await insertProject(ctx.db, {
      inboxIndexed: true,
      doneTaskCount: 0,
      repoId: args.repoId,
      userId: ctx.userId,
      personal: sessions.every((session) => session?.personal !== undefined) ? true : undefined,
      title: args.title,
      rawInput: args.title,
      baseBranch: repo.defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH,
      projectStartDate: Date.now(),
      numId: projectNumId,
    });
    for (const session of sessions) {
      if (session) {
        await patchTaskState(ctx, session._id, {
          projectId,
          inboxProjectRepoId: session.coordinatorRetries !== undefined ? args.repoId : undefined,
          updatedAt: Date.now(),
        });
      }
    }
    await onProjectTasksChanged(ctx, projectId);
    return projectId;
  },
});
