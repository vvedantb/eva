import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { findPullRequestByUrl } from "../_pullRequests/store";
import { EVA_BRANCH_PREFIX } from "@eva/shared/branchPublish";

const EVA_BRANCH_PREFIXES = [
  "task-",
  "project-",
  "session-",
  "automation-",
].map((kind) => `${EVA_BRANCH_PREFIX}${kind}`);

export async function isEvaOwnedPullRequest(
  ctx: MutationCtx | QueryCtx,
  prUrl: string,
  branchName?: string,
): Promise<boolean> {
  if ((await findChatForPrUrl(ctx, prUrl)) !== null) return true;

  if (
    branchName !== undefined &&
    EVA_BRANCH_PREFIXES.some((prefix) => branchName.startsWith(prefix))
  ) {
    return true;
  }

  return false;
}

interface PrChatOwner {
  numId?: number;
  userId: Id<"users">;
  repoId?: Id<"githubRepos">;
}

export type PrChat =
  | ({ kind: "session"; id: Id<"sessions"> } & PrChatOwner)
  | ({ kind: "task"; id: Id<"agentTasks"> } & PrChatOwner)
  | ({ kind: "project"; id: Id<"projects"> } & PrChatOwner);

export async function findChatForPrUrl(
  ctx: MutationCtx | QueryCtx,
  prUrl: string,
): Promise<PrChat | null> {
  const row = await findPullRequestByUrl(ctx.db, prUrl);
  if (!row) return null;
  const owner = row.owner;

  if (owner.kind === "session") {
    const session = await ctx.db.get(owner.sessionId);
    if (!session) return null;
    return {
      kind: "session",
      id: session._id,
      numId: session.numId,
      userId: session.userId,
      repoId: row.repoId,
    };
  }

  if (owner.kind === "project") {
    const project = await ctx.db.get(owner.projectId);
    if (!project) return null;
    return {
      kind: "project",
      id: project._id,
      numId: project.numId,
      userId: project.userId,
      repoId: row.repoId,
    };
  }

  const task = await ctx.db.get(owner.taskId);
  if (!task) return null;
  return {
    kind: "task",
    id: task._id,
    numId: task.numId,
    userId: task.createdBy,
    repoId: row.repoId,
  };
}
