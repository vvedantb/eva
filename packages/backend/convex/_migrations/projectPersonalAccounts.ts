import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { getAIModelProvider } from "../validators";
import { isTerminalTaskStatus } from "../_sessions/finishedTaskSession";
import { projectRetiresSession } from "../_sessions/ownedSession";
import { findWorkChat } from "../_sessions/ownerState";
import { listProjectTasks } from "../_projects/scheduler";
import { findMainChat } from "../_sessionChats/helpers";
import { resolveDefaultProviderAccountId } from "../_userProviderAccounts/defaults";
import {
  pagedReader,
  READ_PAGE_SIZE,
  readAllPages,
} from "../_shared/readLimits";

const resultValidator = v.object({
  projectId: v.id("projects"),
  providerAccountId: v.id("userProviderAccounts"),
  sessionIds: v.array(v.id("sessions")),
});

type ProjectResult = typeof resultValidator.type;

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
        sessionIds: taskChats.map(({ sessionId }) => sessionId),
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
): Promise<{ sessionId: Id<"sessions">; chatId: Id<"sessionChats"> }[]> {
  const found: { sessionId: Id<"sessions">; chatId: Id<"sessionChats"> }[] = [];
  for (const session of await listProjectTasks(ctx.db, project._id)) {
    if (isTerminalTaskStatus(session.workStatus)) continue;
    const chat = await findMainChat(ctx.db, session._id);
    if (
      chat &&
      chat.providerAccountId === undefined &&
      getAIModelProvider(chat.lastModel) === provider
    ) {
      found.push({ sessionId: session._id, chatId: chat._id });
    }
  }
  return found;
}
