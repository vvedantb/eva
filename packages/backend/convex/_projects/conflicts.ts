import { v } from "convex/values";
import { authMutation, getProjectWithAccess } from "../functions";

export const resolveProjectConflicts = authMutation({
  args: { projectId: v.id("projects") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await getProjectWithAccess(
      ctx.db,
      args.projectId,
      ctx.userId,
    );
    throw new Error(
      "A project's own PR takes no new runs. Resolve conflicts in the task whose PR has them.",
    );
  },
});
