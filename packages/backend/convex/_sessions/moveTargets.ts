import { v } from "convex/values";
import { authQuery, getSessionWithAccess } from "../functions";
import {
  gatherAccessibleRepos,
  repoDisplayLabel,
} from "../_githubRepos/helpers";
import { isEntityDeleted } from "../numId";
import { isStandaloneSession } from "./owner";

const PROJECTS_PER_REPO = 20;
const RECENT_SESSIONS_SCAN = 100;
const MAX_SESSION_TARGETS = 30;

export const moveTargets = authQuery({
  args: { sessionId: v.id("sessions") },
  returns: v.object({
    projects: v.array(
      v.object({
        _id: v.id("projects"),
        title: v.string(),
        repoLabel: v.string(),
        sameRepo: v.boolean(),
      }),
    ),
    sessions: v.array(
      v.object({
        _id: v.id("sessions"),
        title: v.string(),
        repoLabel: v.string(),
      }),
    ),
  }),
  handler: async (ctx, args) => {
    const session = await getSessionWithAccess(ctx.db, args.sessionId, ctx.userId);
    const [repos, recent] = await Promise.all([
      gatherAccessibleRepos(ctx.db, ctx.userId, false),
      ctx.db
        .query("sessions")
        .withIndex("by_user", (q) => q.eq("userId", ctx.userId))
        .order("desc")
        .take(RECENT_SESSIONS_SCAN),
    ]);
    const labelByRepo = new Map(
      repos.map((repo) => [repo._id, repoDisplayLabel(repo)]),
    );
    const projectsByRepo = await Promise.all(
      repos.map((repo) =>
        ctx.db
          .query("projects")
          .withIndex("by_repo_and_archived", (q) =>
            q.eq("repoId", repo._id).eq("archivedAt", undefined),
          )
          .order("desc")
          .take(PROJECTS_PER_REPO),
      ),
    );
    const projects = projectsByRepo
      .flat()
      .map((project) => ({
        _id: project._id,
        title: project.title,
        repoLabel: labelByRepo.get(project.repoId) ?? "",
        sameRepo: project.repoId === session.repoId,
      }))
      .sort((a, b) => Number(b.sameRepo) - Number(a.sameRepo));
    const sessions = recent
      .filter(
        (other) =>
          other._id !== session._id &&
          labelByRepo.has(other.repoId) &&
          isStandaloneSession(other) &&
          !isEntityDeleted(other) &&
          other.archive === undefined,
      )
      .slice(0, MAX_SESSION_TARGETS)
      .map((other) => ({
        _id: other._id,
        title: other.title,
        repoLabel: labelByRepo.get(other.repoId) ?? "",
      }));
    return { projects, sessions };
  },
});
