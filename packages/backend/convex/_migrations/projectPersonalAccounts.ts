import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { getAIModelProvider } from "../validators";
import { isTerminalTaskStatus } from "../_sessions/finishedTaskSession";
import { projectRetiresSession } from "../_sessions/ownedSession";
import { findWorkChat } from "../_sessions/ownerState";
import { listProjectTasks } from "../_projects/scheduler";
import { resolveDefaultProviderAccountId } from "../_userProviderAccounts/defaults";
import {
  pagedReader,
  READ_PAGE_SIZE,
  readAllPages,
} from "../_shared/readLimits";

const resultValidator = v.object({
  projectId: v.id("projects"),
  providerAccountId: v.id("userProviderAccounts"),
  taskIds: v.array(v.id("agentTasks")),
});

type ProjectResult = typeof resultValidator.type;

/**
 * One-off fix-up for projects whose coordinator chat was seeded on Team
 * before `chatSeedSettings` defaulted to the owner's own account. For each
 * open project whose Eva chat is on Team while its owner has an own account
 * for that chat's provider: Eva's chat moves to that account, and so does
 * every open child task chat on Team with the same provider (its account is
 * then the project's, held by the project owner). Others stay as they are.
 */
export const moveProjectsOffSeededTeam = internalMutation({
  args: { dryRun: v.boolean() },
  returns: v.array(resultValidator),
  handler: async (ctx, args) => {
    const projects = (
      await readAllPages((cursor) =>
        pagedReader(ctx.db)
          .query("projects")
          .paginate({ cursor, numItems: READ_PAGE_SIZE }),
      )
    ).filter((project) => !projectRetiresSession(project));
    const results: ProjectResult[] = [];
    for (const project of projects) {
      const eva = await findWorkChat(ctx.db, { kind: "project", project });
      if (!eva || eva.chat.providerAccountId !== undefined) continue;
      const provider = getAIModelProvider(eva.chat.lastModel);
      const providerAccountId = await resolveDefaultProviderAccountId(
        ctx.db,
        project.userId,
        eva.chat.lastModel,
      );
      if (providerAccountId === undefined) continue;
      const taskChats = await teamTaskChats(ctx, project, provider);
      results.push({
        projectId: project._id,
        providerAccountId,
        taskIds: taskChats.map(({ taskId }) => taskId),
      });
      if (args.dryRun) continue;
      const updatedAt = Date.now();
      for (const chatId of [eva.chat._id, ...taskChats.map(({ chatId }) => chatId)]) {
        await ctx.db.patch(chatId, { providerAccountId, updatedAt });
      }
    }
    console.log(
      `[migration] moveProjectsOffSeededTeam dryRun=${args.dryRun} projects=${results.length}`,
    );
    return results;
  },
});

async function teamTaskChats(
  ctx: MutationCtx,
  project: Doc<"projects">,
  provider: string,
): Promise<{ taskId: Id<"agentTasks">; chatId: Id<"sessionChats"> }[]> {
  const found: { taskId: Id<"agentTasks">; chatId: Id<"sessionChats"> }[] = [];
  for (const task of await listProjectTasks(ctx.db, project._id)) {
    if (isTerminalTaskStatus(task.status)) continue;
    const own = await findWorkChat(ctx.db, { kind: "task", task });
    if (
      own &&
      own.chat.providerAccountId === undefined &&
      getAIModelProvider(own.chat.lastModel) === provider
    ) {
      found.push({ taskId: task._id, chatId: own.chat._id });
    }
  }
  return found;
}
