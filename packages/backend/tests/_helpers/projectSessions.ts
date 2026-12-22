import type { Doc, Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import { findMainChat } from "../../convex/_sessionChats/helpers";
import { insertWorkSession } from "../../convex/_sessions/work";

/** Inserts a project session the way new work starts: closed, no sandbox, with its main chat. */
export async function createProjectSession(
  ctx: MutationCtx,
  work: {
    repoId: Id<"githubRepos">;
    projectId: Id<"projects">;
    createdBy: Id<"users">;
    title: string;
    workStatus?: NonNullable<Doc<"sessions">["workStatus"]>;
    handoff?: Doc<"sessions">["handoff"];
  },
): Promise<Id<"sessions">> {
  const repo = await ctx.db.get(work.repoId);
  if (!repo) throw new Error("repo missing");
  const session = await insertWorkSession(ctx, {
    repo,
    createdBy: work.createdBy,
    title: work.title,
    workStatus: work.workStatus ?? "todo",
    projectId: work.projectId,
    handoff: work.handoff,
  });
  return session._id;
}

/** A work session's row and main chat. */
export async function sessionAndChat(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<{ session: Doc<"sessions">; mainChat: Doc<"sessionChats"> }> {
  const [session, mainChat] = await Promise.all([
    ctx.db.get(sessionId),
    findMainChat(ctx.db, sessionId),
  ]);
  if (!session || !mainChat) throw new Error("session or chat missing");
  return { session, mainChat };
}
