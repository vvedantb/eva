import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "../_generated/server";
import { authQuery, hasRepoAccess } from "../functions";
import { prStateValidator, sessionRepoFields } from "../validators";
import { resolveSessionBaseBranch } from "./baseBranch";
import {
  linkedRepoDir,
  PRIMARY_REPO_DIR,
} from "../_sandbox_runtime/workspaceLayout";
import {
  findPrimaryPullRequest,
  listOwnerPullRequests,
  sessionRepoPullRequest,
} from "../_pullRequests/store";
import { sessionOwnerTaskId } from "./owner";
import { buildSessionBranchName } from "../_git/branchNames";

export async function insertSessionRepos(
  ctx: MutationCtx,
  session: { sessionId: Id<"sessions">; branchName: string },
  linkedRepos: readonly Doc<"githubRepos">[],
  installDependencies: boolean,
): Promise<void> {
  if (linkedRepos.length === 0) return;
  for (const linkedRepo of linkedRepos) {
    await ctx.db.insert("sessionRepos", {
      sessionId: session.sessionId,
      repoId: linkedRepo._id,
      owner: linkedRepo.owner,
      name: linkedRepo.name,
      installationId: linkedRepo.installationId,
      path: linkedRepoDir(linkedRepo.name),
      branchName: session.branchName,
      baseBranch: resolveSessionBaseBranch(
        { baseBranch: undefined },
        linkedRepo,
      ),
      installDependencies,
      ...(linkedRepo.devPort !== undefined
        ? { devPort: linkedRepo.devPort }
        : {}),
      ...(linkedRepo.devCommand !== undefined
        ? { devCommand: linkedRepo.devCommand }
        : {}),
    });
  }
  await ctx.db.patch(session.sessionId, {
    linkedRepoCount: linkedRepos.length,
  });
}

export const sessionRepoValidator = v.object({
  _id: v.id("sessionRepos"),
  _creationTime: v.number(),
  ...sessionRepoFields,
});

const sessionRepoListItemValidator = v.object({
  kind: v.union(v.literal("primary"), v.literal("linked")),
  sessionRepoId: v.optional(v.id("sessionRepos")),
  repoId: v.id("githubRepos"),
  owner: v.string(),
  name: v.string(),
  rootDirectory: v.optional(v.string()),
  label: v.optional(v.string()),
  logoUrl: v.optional(v.union(v.string(), v.null())),
  path: v.string(),
  branchName: v.string(),
  baseBranch: v.string(),
  prUrl: v.optional(v.string()),
  prState: v.optional(prStateValidator),
  installDependencies: v.optional(v.boolean()),
  clonedAt: v.optional(v.number()),
  devPort: v.optional(v.number()),
});

export const listRepos = authQuery({
  args: { sessionId: v.id("sessions") },
  returns: v.array(sessionRepoListItemValidator),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session) return [];
    if (!(await hasRepoAccess(ctx.db, session.repoId, ctx.userId))) return [];

    const repo = await ctx.db.get(session.repoId);
    if (!repo) return [];
    const branchName = session.branchName ?? buildSessionBranchName(session._id);
    const prs = await listOwnerPullRequests(ctx.db, {
      kind: "session",
      sessionId: session._id,
    });
    const ownerTaskId = sessionOwnerTaskId(session);
    const primaryPr =
      ownerTaskId === undefined
        ? sessionRepoPullRequest(prs, undefined)
        : await findPrimaryPullRequest(ctx.db, {
            kind: "task",
            taskId: ownerTaskId,
          });
    const primary = {
      kind: "primary" as const,
      repoId: repo._id,
      owner: repo.owner,
      name: repo.name,
      rootDirectory: repo.rootDirectory,
      label: repo.label,
      logoUrl: repo.logoStorageId
        ? await ctx.storage.getUrl(repo.logoStorageId)
        : undefined,
      path: PRIMARY_REPO_DIR,
      branchName,
      baseBranch: resolveSessionBaseBranch(session, repo),
      prUrl: primaryPr?.prUrl,
      prState: primaryPr?.state,
    };

    const links = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("sessionRepos")
        .withIndex("by_session", (q) => q.eq("sessionId", args.sessionId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    const linked = await Promise.all(
      links.map(async (link) => {
        const linkedRepo = await ctx.db.get(link.repoId);
        const linkedPr = sessionRepoPullRequest(prs, link._id);
        return {
          kind: "linked" as const,
          sessionRepoId: link._id,
          repoId: link.repoId,
          owner: link.owner,
          name: link.name,
          rootDirectory: linkedRepo?.rootDirectory,
          label: linkedRepo?.label,
          logoUrl: linkedRepo?.logoStorageId
            ? await ctx.storage.getUrl(linkedRepo.logoStorageId)
            : undefined,
          path: link.path,
          branchName: link.branchName,
          baseBranch: link.baseBranch,
          prUrl: linkedPr?.prUrl,
          prState: linkedPr?.state,
          installDependencies: link.installDependencies,
          clonedAt: link.clonedAt,
          devPort: link.devPort,
        };
      }),
    );

    return [primary, ...linked];
  },
});

export const getSessionRepoInternal = internalQuery({
  args: { id: v.id("sessionRepos") },
  returns: v.union(sessionRepoValidator, v.null()),
  handler: async (ctx, args) => await ctx.db.get(args.id),
});

export const listLinkedReposInternal = internalQuery({
  args: { sessionId: v.id("sessions") },
  returns: v.array(sessionRepoValidator),
  handler: async (ctx, args) =>
    await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("sessionRepos")
        .withIndex("by_session", (q) => q.eq("sessionId", args.sessionId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
});

export const patchSessionRepo = internalMutation({
  args: {
    id: v.id("sessionRepos"),
    clonedAt: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, { clonedAt: args.clonedAt });
    return null;
  },
});
