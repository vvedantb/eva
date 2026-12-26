import { v } from "convex/values";
import { syncPrTitleIfRenamed } from "../_github/prTitleSync";
import { internalMutation, internalQuery } from "../_generated/server";
import type { DatabaseReader } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import {
  authMutation,
  authQuery,
  hasRepoAccess,
  listProjectTasksForUser,
  hasSessionAccess,
} from "../functions";
import { prOwnerRefValidator } from "../_validators/tableFields";
import {
  prOriginValidator,
  prOwnerValidator,
  prStateValidator,
  pullRequestFields,
} from "../validators";
import {
  findPullRequestByUrl,
  listOwnerPullRequests,
  recordPullRequest,
  ownerRef,
  setPullRequestWatch,
  startPullRequestWatch,
  taskRelatedPrLinks,
  type PrOwnerRef,
} from "./store";
import { siblingPrValidator } from "../prBody";
import { chatRefValidator } from "../_validators/shapes";
import { buildPrIntent } from "../_github/prIntent";
import { githubPrUrl, isLivePrState } from "@eva/shared";
import { gatherAccessibleRepos } from "../_githubRepos/helpers";

const pullRequestValidator = v.object({
  _id: v.id("pullRequests"),
  _creationTime: v.number(),
  ...pullRequestFields,
});

const pullRequestListItemValidator = v.object({
  _id: v.id("pullRequests"),
  prUrl: v.string(),
  prNumber: v.number(),
  title: v.optional(v.string()),
  state: prStateValidator,
  primary: v.boolean(),
  origin: prOriginValidator,
  headBranch: v.optional(v.string()),
  baseBranch: v.optional(v.string()),
  repoId: v.id("githubRepos"),
  repoOwner: v.string(),
  repoName: v.string(),
  linkedRepo: v.boolean(),
  watching: v.boolean(),
  createdAt: v.number(),
  updatedAt: v.number(),
});

async function canReadOwner(
  db: DatabaseReader,
  owner: PrOwnerRef,
  userId: Id<"users">,
): Promise<boolean> {
  if (owner.kind === "session") {
    const session = await db.get(owner.sessionId);
    return session !== null && (await hasSessionAccess(db, session, userId));
  }
  const project = await db.get(owner.projectId);
  return project !== null && (await hasRepoAccess(db, project.repoId, userId));
}

export const listForOwner = authQuery({
  args: { owner: prOwnerRefValidator },
  returns: v.array(pullRequestListItemValidator),
  handler: async (ctx, args) => {
    if (!(await canReadOwner(ctx.db, args.owner, ctx.userId))) return [];
    const listed = await listOwnerPullRequests(ctx.db, args.owner);
    const readable = await Promise.all(
      listed.map((row) => hasRepoAccess(ctx.db, row.repoId, ctx.userId)),
    );
    const rows = listed.filter((_, index) => readable[index]);
    rows.sort((a, b) => Number(b.primary) - Number(a.primary));
    return await Promise.all(
      rows.map(async (row) => {
        const repo = await ctx.db.get(row.repoId);
        const match = /github\.com\/([^/]+)\/([^/]+)\/pull\//.exec(row.prUrl);
        return {
          _id: row._id,
          prUrl: row.prUrl,
          prNumber: row.prNumber,
          title: row.title,
          state: row.state,
          primary: row.primary,
          origin: row.origin,
          headBranch: row.headBranch,
          baseBranch: row.baseBranch,
          repoId: row.repoId,
          repoOwner: repo?.owner ?? match?.[1] ?? "",
          repoName: repo?.name ?? match?.[2] ?? "",
          linkedRepo:
            row.owner.kind === "session" &&
            row.owner.sessionRepoId !== undefined,
          watching: row.watch !== undefined,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        };
      }),
    );
  },
});

async function findPullRequestByLink(
  db: DatabaseReader,
  link: { owner: string; name: string; prNumber: number },
  userId: Id<"users">,
) {
  const exact = await findPullRequestByUrl(
    db,
    githubPrUrl(link.owner, link.name, link.prNumber),
  );
  if (exact !== null) return exact;
  const repos = await gatherAccessibleRepos(db, userId, true);
  const repo = repos.find(
    (row) =>
      row.owner.toLowerCase() === link.owner.toLowerCase() &&
      row.name.toLowerCase() === link.name.toLowerCase(),
  );
  if (repo === undefined) return null;
  return await findPullRequestByUrl(
    db,
    githubPrUrl(repo.owner, repo.name, link.prNumber),
  );
}

/**
 * What Eva already knows about a PR link in chat, shown while GitHub answers
 * `github.getPullRequestCard`. Null when Eva has no row or the caller cannot
 * read the row's repo.
 */
export const getStoredCard = authQuery({
  args: { owner: v.string(), name: v.string(), prNumber: v.number() },
  returns: v.union(
    v.object({
      title: v.string(),
      status: v.union(
        v.literal("open"),
        v.literal("closed"),
        v.literal("merged"),
      ),
      draft: v.boolean(),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const row = await findPullRequestByLink(ctx.db, args, ctx.userId);
    if (row === null || row.title === undefined) return null;
    if (!(await hasRepoAccess(ctx.db, row.repoId, ctx.userId))) return null;
    return {
      title: row.title,
      status: row.state === "draft" ? "open" : row.state,
      draft: row.state === "draft",
    };
  },
});

const projectPullRequestValidator = v.object({
  _id: v.id("pullRequests"),
  prUrl: v.string(),
  prNumber: v.number(),
  title: v.optional(v.string()),
  state: prStateValidator,
  repoName: v.optional(v.string()),
  taskTitle: v.string(),
  taskNumId: v.optional(v.number()),
  createdAt: v.number(),
});

export const listForProject = authQuery({
  args: { projectId: v.id("projects") },
  returns: v.array(projectPullRequestValidator),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project || !(await hasRepoAccess(ctx.db, project.repoId, ctx.userId)))
      return [];
    const listed = await listProjectTasksForUser(ctx.db, args.projectId, ctx.userId, "all");
    listed.sort((a, b) => Number(a.deletedAt !== undefined) - Number(b.deletedAt !== undefined));
    const access = new Map<Id<"githubRepos">, Promise<boolean>>();
    const readableRepo = (repoId: Id<"githubRepos">) => {
      const known = access.get(repoId);
      if (known) return known;
      const result = hasRepoAccess(ctx.db, repoId, ctx.userId);
      access.set(repoId, result);
      return result;
    };
    const perTask = await Promise.all(
      listed.map(async (task) => {
        const rows = await listOwnerPullRequests(ctx.db, { kind: "session", sessionId: task._id });
        const readable = await Promise.all(
          rows.map((row) => row.repoId === task.repoId || readableRepo(row.repoId)),
        );
        return rows
          .filter((_, index) => readable[index])
          .map((row) => ({ row, task }));
      }),
    );
    const repoNames = new Map<Id<"githubRepos">, Promise<string | undefined>>();
    const repoNameOf = (repoId: Id<"githubRepos">) => {
      const known = repoNames.get(repoId);
      if (known) return known;
      const name = ctx.db.get(repoId).then(repo => repo?.name);
      repoNames.set(repoId, name);
      return name;
    };
    return await Promise.all(
      perTask.flat().map(async ({ row, task }) => ({
        _id: row._id,
        prUrl: row.prUrl,
        prNumber: row.prNumber,
        title: row.title,
        state: row.state,
        repoName:
          row.repoId === project.repoId
            ? undefined
            : await repoNameOf(row.repoId),
        taskTitle: task.title,
        taskNumId: task.numId,
        createdAt: row.createdAt,
      })),
    );
  },
});

export const setWatch = authMutation({
  args: { pullRequestId: v.id("pullRequests"), watching: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { pullRequestId, watching }) => {
    const row = await ctx.db.get(pullRequestId);
    if (!row) return null;
    const owner = ownerRef(row.owner);
    if (!(await canReadOwner(ctx.db, owner, ctx.userId))) {
      throw new Error("Not authorized");
    }
    if (!watching) {
      if (row.watch !== undefined) {
        await setPullRequestWatch(ctx, row._id, undefined);
      }
      return null;
    }
    if (row.watch === undefined && isLivePrState(row.state)) {
      await startPullRequestWatch(ctx, row._id);
    }
    return null;
  },
});

export const listForOwnerInternal = internalQuery({
  args: { owner: prOwnerRefValidator },
  returns: v.array(pullRequestValidator),
  handler: async (ctx, args) => await listOwnerPullRequests(ctx.db, args.owner),
});

export const taskRelatedPrLinksInternal = internalQuery({
  args: { sessionId: v.id("sessions") },
  returns: v.array(siblingPrValidator),
  handler: async (ctx, args) => await taskRelatedPrLinks(ctx.db, args.sessionId),
});

export const getByUrlInternal = internalQuery({
  args: { prUrl: v.string() },
  returns: v.union(pullRequestValidator, v.null()),
  handler: async (ctx, args) => await findPullRequestByUrl(ctx.db, args.prUrl),
});

export const prIntentInternal = internalQuery({
  args: { owner: chatRefValidator },
  returns: v.string(),
  handler: async (ctx, args) => await buildPrIntent(ctx, args.owner),
});

export const record = internalMutation({
  args: {
    owner: prOwnerValidator,
    repoId: v.id("githubRepos"),
    prUrl: v.string(),
    state: prStateValidator,
    primary: v.boolean(),
    origin: prOriginValidator,
    headBranch: v.optional(v.string()),
    baseBranch: v.optional(v.string()),
    title: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await recordPullRequest(ctx, args);
    await syncPrTitleIfRenamed(ctx, {
      prUrl: args.prUrl,
      sentTitle: args.title,
    });
    return null;
  },
});
