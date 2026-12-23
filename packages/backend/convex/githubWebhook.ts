import { FALLBACK_GIT_BASE_BRANCH, isLivePrState } from "@eva/shared";
import { settleSessionPrs } from "./_agentTasks/settle";
import { dropQueuedPrOpenFollowUp } from "./_agentTasks/taskPr";
import { loadWorkSession } from "./_sessions/record";
import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { onProjectTasksChanged } from "./functions";
import { notifyIfSessionPrsSettled } from "./_sessions/prSettled";
import {
  derivePrStateFromEvent,
  findPullRequestByUrl,
  listOwnerPullRequests,
  ownerRef,
  parseEvaOwnerBranch,
  recordPullRequest,
  resolvePrOwnerFromBranch,
  setPullRequestState,
  type PrState,
} from "./_pullRequests/store";
import { findReposByOwnerAndName } from "./_githubRepos/helpers";
import { scheduleLogoSync } from "./_githubRepos/logo";
import { resolveProjectBranchName } from "./_git/branchNames";
import { onCommentWorkMerged } from "./_projects/commentWork";
import { requestProjectPreviewSync } from "./_projects/preview";

const TRACKED_ACTIONS = new Set([
  "opened",
  "reopened",
  "ready_for_review",
  "converted_to_draft",
  "closed",
  "edited",
]);

/**
 * Every `pull_request` webhook lands here (see `http.ts`). The PR row is the
 * one record of truth, so it is updated first — or created, when the PR was
 * opened on an Eva branch by the agent (or by hand) rather than by Eva's own
 * flow — and only then does the owner react, reading the state of every PR it
 * holds. With one PR per owner this behaves exactly as it always has.
 */
export const handlePullRequestEvent = internalMutation({
  args: {
    prUrl: v.string(),
    action: v.string(),
    draft: v.optional(v.boolean()),
    merged: v.optional(v.boolean()),
    mergeCommitSha: v.optional(v.string()),
    title: v.optional(v.string()),
    updatedAt: v.optional(v.number()),
    headBranch: v.optional(v.string()),
    baseBranch: v.optional(v.string()),
    repoOwner: v.optional(v.string()),
    repoName: v.optional(v.string()),
    headInSameRepo: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (!TRACKED_ACTIONS.has(args.action)) return null;
    let row = await findPullRequestByUrl(ctx.db, args.prUrl);
    const previousState: PrState | undefined = row?.state;
    const eventState = derivePrStateFromEvent(
      args.action,
      args.draft,
      args.merged,
    );
    const staleLiveEvent =
      previousState !== undefined &&
      !isLivePrState(previousState) &&
      eventState !== null &&
      isLivePrState(eventState) &&
      args.action !== "reopened";
    const olderThan = (seenAt: number | undefined) =>
      args.updatedAt !== undefined &&
      seenAt !== undefined &&
      args.updatedAt < seenAt;
    const outOfOrder =
      eventState !== "merged" && olderThan(row?.githubStateAt);
    const nextState = staleLiveEvent || outOfOrder ? null : eventState;
    if (row) {
      await setPullRequestState(ctx, row, {
        state: nextState ?? row.state,
        ...(nextState === null ? {} : { githubStateAt: args.updatedAt }),
        ...(olderThan(row.githubDetailsAt)
          ? {}
          : {
              title: args.title,
              headBranch: args.headBranch,
              baseBranch: args.baseBranch,
              githubDetailsAt: args.updatedAt,
            }),
      });
      row = await ctx.db.get(row._id);
      if (!row) return null;
    } else {
      row = await attachUntrackedPullRequest(ctx, args, nextState);
      if (!row) return null;
      await ctx.db.patch(row._id, {
        githubStateAt: args.updatedAt,
        githubDetailsAt: args.updatedAt,
      });
    }
    if (nextState === null || nextState === previousState) return null;

    const owner = row.owner;
    let work: { sessionId: Id<"sessions">; projectId: Id<"projects"> } | undefined;
    if (owner.kind === "session") {
      await notifyIfSessionPrsSettled(ctx, owner.sessionId, previousState);
      if (nextState === "merged" && args.mergeCommitSha !== undefined) {
        await ctx.scheduler.runAfter(
          15_000,
          internal.github.verifySessionPrMerged,
          { prUrl: row.prUrl, mergeCommitSha: args.mergeCommitSha },
        );
      }
      const projectId = (await loadWorkSession(ctx.db, owner.sessionId))?.projectId;
      if (projectId === undefined) return null;
      work = { sessionId: owner.sessionId, projectId };
    }

    const terminal = nextState === "merged" || nextState === "closed";
    let finished = false;
    if (work !== undefined && nextState === "merged") {
      await onCommentWorkMerged(ctx, {
        ...work,
        baseBranch: row.baseBranch,
        mergeCommit: args.mergeCommitSha,
      });
    }
    if (work !== undefined && terminal) {
      await dropQueuedPrOpenFollowUp(ctx, work.sessionId, row.prUrl);
      finished = await settleSessionPrs(ctx, work.sessionId);
      if (nextState === "merged" && !finished) {
        await onProjectTasksChanged(ctx, work.projectId);
      }
    }
    if (terminal) {
      await ctx.db.insert("githubWebhookEvents", {
        event: "pull_request",
        action: "closed",
        prUrl: row.prUrl,
        merged: nextState === "merged",
        status: finished ? "completed" : "skipped",
        createdAt: Date.now(),
        ...(work !== undefined ? { sessionId: work.sessionId } : {}),
      });
    }
    return null;
  },
});

async function attachUntrackedPullRequest(
  ctx: MutationCtx,
  args: {
    prUrl: string;
    title?: string;
    headBranch?: string;
    baseBranch?: string;
    repoOwner?: string;
    repoName?: string;
    headInSameRepo?: boolean;
  },
  nextState: PrState | null,
): Promise<Doc<"pullRequests"> | null> {
  if (
    args.headBranch === undefined ||
    args.repoOwner === undefined ||
    args.repoName === undefined ||
    args.headInSameRepo === false
  ) {
    return null;
  }
  const resolved = await resolvePrOwnerFromBranch(ctx.db, {
    branch: args.headBranch,
    repoOwner: args.repoOwner,
    repoName: args.repoName,
  });
  if (!resolved) return null;
  const existing = await listOwnerPullRequests(ctx.db, ownerRef(resolved.owner));
  const ownerHasPrimary = existing.some((row) => row.primary);
  return await recordPullRequest(ctx, {
    owner: resolved.owner,
    repoId: resolved.repoId,
    prUrl: args.prUrl,
    state: nextState ?? "open",
    primary: resolved.isMainBranch && !ownerHasPrimary,
    origin: resolved.isMainBranch ? "eva" : "agent",
    headBranch: args.headBranch,
    baseBranch: args.baseBranch,
    title: args.title,
  });
}

/**
 * On push to a repo's configured base branch, schedule a skill sync when the
 * commit set touches `.agents/skills` or `.claude/skills`, and a `.eva/` config
 * sync when it touches `.eva/`, and an app logo sync when it touches a favicon
 * or `index.html` (each also fires when path lists are empty — e.g. some
 * force-pushes — so we still converge).
 */
export const handlePushToBaseBranch = internalMutation({
  args: {
    owner: v.string(),
    name: v.string(),
    branch: v.string(),
    touchedSkillsPath: v.boolean(),
    touchedEvaConfig: v.boolean(),
    touchedLogo: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const siblings = await findReposByOwnerAndName(ctx.db, args);
    if (siblings.length === 0) return null;

    const workflowRepo =
      siblings.find(
        (repo) =>
          repo.parentRepoId === undefined && repo.rootDirectory === undefined,
      ) ??
      siblings.find((repo) => repo.parentRepoId === undefined) ??
      siblings[0];
    if (!workflowRepo) return null;

    const baseBranch =
      workflowRepo.defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH;
    if (args.branch !== baseBranch) return null;

    if (args.touchedSkillsPath && workflowRepo.connected !== false) {
      await ctx.scheduler.runAfter(
        0,
        internal._repoSkills.sync.syncRepoInternal,
        { repoId: workflowRepo._id },
      );
    }
    if (
      args.touchedEvaConfig &&
      siblings.some((repo) => repo.connected !== false)
    ) {
      await ctx.scheduler.runAfter(
        0,
        internal._evaConfig.sync.syncEvaConfig,
        { repoId: workflowRepo._id },
      );
    }
    if (args.touchedLogo) {
      await scheduleLogoSync(
        ctx,
        siblings
          .filter((repo) => repo.connected !== false && repo.hidden !== true)
          .map((repo) => repo._id),
      );
    }
    return null;
  },
});

/**
 * On push to a project's branch (`eva/project-<id>`), its running preview
 * pulls the new commit and restarts its background commands. A paused
 * preview pulls on its next start. Pushes to other branches, or to a
 * same-named branch in another repo, are ignored.
 */
export const handlePushToProjectBranch = internalMutation({
  args: {
    owner: v.string(),
    name: v.string(),
    branch: v.string(),
    commit: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const parsed = parseEvaOwnerBranch(args.branch);
    if (parsed?.kind !== "project") return null;
    const projectId = ctx.db.normalizeId("projects", parsed.id);
    const project = projectId ? await ctx.db.get(projectId) : null;
    if (!project) return null;
    if (resolveProjectBranchName(project._id, project) !== args.branch) {
      return null;
    }
    const repo = await ctx.db.get(project.repoId);
    if (
      !repo ||
      repo.owner.toLowerCase() !== args.owner.toLowerCase() ||
      repo.name.toLowerCase() !== args.name.toLowerCase()
    ) {
      return null;
    }
    await requestProjectPreviewSync(ctx, project._id, {
      mode: "pull",
      ...(args.commit !== undefined ? { commit: args.commit } : {}),
    });
    return null;
  },
});
