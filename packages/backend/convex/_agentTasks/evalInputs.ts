import { v } from "convex/values";
import { internalQuery } from "../_generated/server";
import { resolveTextForPrompt } from "./workflowQueries";
import { loadWorkSession } from "../_sessions/record";

export const getTaskEvalInputs = internalQuery({
  args: { ids: v.array(v.id("sessions")) },
  returns: v.array(
    v.object({
      id: v.id("sessions"),
      title: v.string(),
      description: v.optional(v.string()),
      taskNumber: v.optional(v.number()),
      isQuickTask: v.boolean(),
      repoOwner: v.string(),
      repoName: v.string(),
      rootDirectory: v.string(),
      systemPrompt: v.optional(v.string()),
      agentMemoryEnabled: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    const rows = await Promise.all(
      args.ids.map(async (id) => {
        const task = await loadWorkSession(ctx.db, id);
        if (!task) return null;
        const repo = await ctx.db.get(task.repoId);
        if (!repo) return null;
        return {
          id,
          title: task.title,
          description: await resolveTextForPrompt(
            ctx,
            task.description,
            { repoId: repo._id, userId: task.createdBy ?? task.userId },
          ),
          taskNumber: task.numId,
          isQuickTask: task.projectId === undefined,
          repoOwner: repo.owner,
          repoName: repo.name,
          rootDirectory: repo.rootDirectory ?? "",
          systemPrompt: repo.systemPrompt,
          agentMemoryEnabled: repo.agentMemoryEnabled === true,
        };
      }),
    );
    return rows.filter((row) => row !== null);
  },
});
