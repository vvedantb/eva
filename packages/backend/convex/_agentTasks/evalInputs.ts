import { v } from "convex/values";
import { internalQuery } from "../_generated/server";
import { resolveTextForPrompt } from "./workflowQueries";

export const getTaskEvalInputs = internalQuery({
  args: { ids: v.array(v.id("agentTasks")) },
  returns: v.array(
    v.object({
      id: v.id("agentTasks"),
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
        const task = await ctx.db.get(id);
        if (!task?.repoId) return null;
        const repo = await ctx.db.get(task.repoId);
        if (!repo) return null;
        return {
          id,
          title: task.title,
          description: await resolveTextForPrompt(
            ctx,
            task.description,
            { repoId: repo._id, userId: task.createdBy },
          ),
          taskNumber: task.taskNumber,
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
