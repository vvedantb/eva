import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import {
  internalQuery,
  type DatabaseReader,
  type MutationCtx,
} from "../_generated/server";
import { allocateNumId } from "../numId";
import { getAIModelProvider, normalizeAIModel } from "../validators";
import { buildSessionBranchName } from "../_git/branchNames";
import { ensureMainChat, findMainChat } from "../_sessionChats/helpers";
import { resolveSessionBaseBranch } from "../_sessions/baseBranch";
import { resolveDefaultProviderAccountId } from "../_userProviderAccounts/defaults";
import type { OwnerChat } from "../_sessions/owner";

export const AVE_MODEL = normalizeAIModel("claude:opus");

export const AVE_REPO_UNSET_MESSAGE =
  "Manager Ave is not set up yet. An admin must pick the Ave repo in its repo settings.";

export async function aveSandboxRepoId(
  db: DatabaseReader,
): Promise<Id<"githubRepos"> | undefined> {
  return (await db.query("appSettings").first())?.aveSandboxRepoId;
}

/** The Ave chat of a live thread, created with its session on first use. */
export async function ensureAveChat(
  ctx: MutationCtx,
  thread: Doc<"aveThreads">,
): Promise<OwnerChat> {
  const existing = await findAveChat(ctx.db, thread);
  if (existing) return existing;
  const repoId = await aveSandboxRepoId(ctx.db);
  if (repoId === undefined) throw new ConvexError(AVE_REPO_UNSET_MESSAGE);
  const repo = await ctx.db.get(repoId);
  if (!repo) throw new ConvexError(AVE_REPO_UNSET_MESSAGE);
  const sessionId = await ctx.db.insert("sessions", {
    repoId,
    userId: thread.userId,
    createdBy: thread.userId,
    title: "Manager Ave",
    owner: { kind: "ave", threadId: thread._id },
    status: "closed",
    numId: await allocateNumId(ctx.db, repoId, "sessions"),
    branchName: "",
    baseBranch: resolveSessionBaseBranch({}, repo),
    updatedAt: Date.now(),
  });
  await ctx.db.patch(sessionId, {
    branchName: buildSessionBranchName(sessionId),
  });
  await ctx.db.patch(thread._id, { sessionId, updatedAt: Date.now() });
  const session = await ctx.db.get(sessionId);
  if (!session) throw new Error("Manager Ave session was not created");
  const providerAccountId = await resolveDefaultProviderAccountId(
    ctx.db,
    thread.userId,
    AVE_MODEL,
  );
  const chat = await ensureMainChat(ctx, session, {
    lastModel: AVE_MODEL,
    provider: getAIModelProvider(AVE_MODEL),
    providerAccountId,
  });
  return { session, chat };
}

export async function findAveChat(
  db: DatabaseReader,
  thread: Pick<Doc<"aveThreads">, "sessionId">,
): Promise<OwnerChat | null> {
  if (thread.sessionId === undefined) return null;
  const session = await db.get(thread.sessionId);
  if (!session) return null;
  const chat = await findMainChat(db, session._id);
  return chat ? { session, chat } : null;
}

export const isAveSandbox = internalQuery({
  args: { sandboxId: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const session = await ctx.db
      .query("sessions")
      .withIndex("by_sandbox", (q) => q.eq("sandboxId", args.sandboxId))
      .first();
    return session?.owner?.kind === "ave";
  },
});
