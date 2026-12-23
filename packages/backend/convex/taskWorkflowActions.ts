"use node";

import { ConvexError, v } from "convex/values";
import type { FunctionReturnType, GenericActionCtx } from "convex/server";
import { action, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { DataModel, Id } from "./_generated/dataModel";
import { getInstallationOctokit } from "./githubAuth";
import { extractPrNumber } from "./_github/prUrl";
import {
  convertPullRequestToDraft,
  markPullRequestReadyForReview,
  removeLegacyDraftLabel,
  syncPullRequestDraftState,
} from "./_github/pullRequestDraftState";
import { taskPullRequestLabels } from "./_github/prLabels";
import { isBranchNotAheadError } from "./_github/prErrors";
import {
  createPullRequestWithGitHub,
  findMergedPullRequestUrlForBranch,
  getPullRequest,
  patchPullRequest,
  refreshPullRequestBodyWithGitHub,
} from "./_github/pullRequestWrite";
import { getActionRepoWithAccess } from "./functions";
import {
  buildPrBody,
  buildTaskPrSections,
  buildProjectPrSections,
  upsertRelatedPrsBlock,
  type SiblingPr,
} from "./prBody";
import { buildEvaTaskUrl, buildEvaProjectUrl } from "./_env/webAppUrl";
import { resolveStableDeploymentUrl } from "./_deployment/deploymentHelpers";
import { deploymentAttempt, type pollObservation } from "./_deployment/poll";
import { fetchGitHubDeploymentSnapshot } from "./_github/deploymentSnapshot";
import { errorMessage } from "@vvedantb/server";

export { buildEvaTaskUrl, buildEvaSessionUrl } from "./_env/webAppUrl";

function buildTaskPullRequestBody(params: {
  repoOwner: string;
  repoName: string;
  sessionId: Id<"sessions">;
  projectId: Id<"projects"> | undefined;
  taskDescription: string | undefined;
  rootDirectory: string;
  relatedPrs: readonly SiblingPr[];
}): string {
  const sections = buildTaskPrSections(params.taskDescription);
  const evaUrl = buildEvaTaskUrl(
    params.repoOwner,
    params.repoName,
    params.sessionId,
    params.projectId,
    params.rootDirectory || undefined,
  );
  return upsertRelatedPrsBlock(
    buildPrBody(sections, evaUrl),
    params.relatedPrs,
  );
}

async function withVisiblePrFailure<T>(
  label: string,
  attempt: () => Promise<T>,
): Promise<T> {
  try {
    return await attempt();
  } catch (error) {
    const message = errorMessage(error);
    console.error(`[pr] ${label} failed: ${message}`);
    throw new ConvexError(message);
  }
}

/** Manually creates the PR for a task branch — used when the workflow's auto
 * PR step failed. Idempotent: returns the existing PR URL if one is already
 * live on the task branch. The body matches the format the workflow would produce. */
export const createTaskPr = action({
  args: { sessionId: v.id("sessions") },
  returns: v.object({ url: v.string() }),
  handler: async (ctx, args): Promise<{ url: string }> =>
    withVisiblePrFailure(`createTaskPr session=${args.sessionId}`, async () => {
      const identity = await ctx.auth.getUserIdentity();
      if (!identity) {
        throw new Error("Not authenticated");
      }

      const data = await ctx.runQuery(
        internal.taskWorkflow.getTaskPrCreationData,
        { sessionId: args.sessionId },
      );
      await getActionRepoWithAccess(ctx, data.repoId);
      return {
        url: await openTaskPr(ctx, args.sessionId, data, data.isQuickTask),
      };
    }),
});

type TaskPrCreationData = FunctionReturnType<
  typeof internal.taskWorkflow.getTaskPrCreationData
>;

async function openTaskPr(
  ctx: GenericActionCtx<DataModel>,
  sessionId: Id<"sessions">,
  data: TaskPrCreationData,
  draft: boolean,
): Promise<string> {
  if (data.existingPrUrl) return data.existingPrUrl;
  const mergedPrUrl = await findMergedPullRequestUrlForBranch(data);
  if (mergedPrUrl) return mergedPrUrl;

  const prUrl = await createPullRequestWithGitHub({
    installationId: data.installationId,
    repoOwner: data.repoOwner,
    repoName: data.repoName,
    branchName: data.branchName,
    baseBranch: data.baseBranch,
    title: data.taskTitle,
    body: buildTaskPullRequestBody({
      repoOwner: data.repoOwner,
      repoName: data.repoName,
      sessionId,
      projectId: data.projectId,
      taskDescription: data.taskDescription,
      rootDirectory: data.rootDirectory,
      relatedPrs: data.relatedPrs,
    }),
    labels: taskPullRequestLabels({
      rootDirectory: data.rootDirectory,
      isQuickTask: data.isQuickTask,
    }),
    draft,
  });

  await ctx.runMutation(internal.taskWorkflow.recordManualTaskPr, {
    sessionId,
    prUrl,
    draft,
    title: data.taskTitle,
  });
  return prUrl;
}

/**
 * Opens the PR for the branch a finished turn pushed. The next turn can move
 * the session to a new branch while this runs. That only happens once the
 * pushed branch merged, so there is no PR left to open.
 */
export const ensureTaskChatPr = internalAction({
  args: { sessionId: v.id("sessions"), branchName: v.string() },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const data = await ctx.runQuery(
      internal.taskWorkflow.getTaskPrCreationData,
      { sessionId: args.sessionId },
    );
    if (data.taskStatus === "cancelled") return null;
    if (data.branchName !== args.branchName) return null;
    if (data.branchMerged && data.existingPrUrl === null) return null;
    try {
      await openTaskPr(
        ctx,
        args.sessionId,
        data,
        data.taskStatus !== "code_review",
      );
    } catch (error) {
      if (!isBranchNotAheadError(error)) throw error;
    }
    return null;
  },
});

/** Manually creates the PR for a project branch — used when the workflow's
 * auto PR step (driven by the first task to complete) failed. Idempotent:
 * returns the existing PR URL if one is already tracked on the project. The
 * body summarises the project and lists tasks that have completed at least
 * one successful run, so users can recover even after multiple tasks have
 * landed without a PR. */
export const createProjectPr = action({
  args: { projectId: v.id("projects") },
  returns: v.object({ url: v.string() }),
  handler: async (ctx, args): Promise<{ url: string }> =>
    withVisiblePrFailure(
      `createProjectPr project=${args.projectId}`,
      async () => {
        const identity = await ctx.auth.getUserIdentity();
        if (!identity) {
          throw new Error("Not authenticated");
        }

        const data = await ctx.runQuery(
          internal.projects.getProjectPrCreationData,
          { projectId: args.projectId },
        );
        await getActionRepoWithAccess(ctx, data.repoId);

        if (data.existingPrUrl) {
          return { url: data.existingPrUrl };
        }

        const sections = buildProjectPrSections(
          data.projectTitle,
          data.projectDescription,
          data.completedTasks,
        );
        const evaUrl = buildEvaProjectUrl(
          data.repoOwner,
          data.repoName,
          args.projectId,
          data.rootDirectory || undefined,
        );
        const body = buildPrBody(sections, evaUrl);

        const labels = taskPullRequestLabels({
          rootDirectory: data.rootDirectory,
          isQuickTask: false,
        });

        const prUrl: string = await ctx.runAction(
          internal.taskWorkflowActions.createPullRequest,
          {
            installationId: data.installationId,
            repoOwner: data.repoOwner,
            repoName: data.repoName,
            branchName: data.branchName,
            baseBranch: data.baseBranch,
            title: data.projectTitle,
            body,
            labels,
            draft: false,
          },
        );

        await ctx.runMutation(internal.pullRequests.record, {
          owner: { kind: "project", projectId: args.projectId },
          repoId: data.repoId,
          prUrl,
          state: "open",
          primary: true,
          origin: "eva",
          headBranch: data.branchName,
          baseBranch: data.baseBranch,
          title: data.projectTitle,
        });

        return { url: prUrl };
      },
    ),
});

export const createPullRequest = internalAction({
  args: {
    installationId: v.number(),
    repoOwner: v.string(),
    repoName: v.string(),
    branchName: v.string(),
    baseBranch: v.optional(v.string()),
    title: v.string(),
    body: v.string(),
    labels: v.array(v.string()),
    draft: v.optional(v.boolean()),
  },
  returns: v.string(),
  handler: async (_ctx, args): Promise<string> => {
    return await createPullRequestWithGitHub(args);
  },
});

/**
 * Gives a pull request its owner's current title, and reads it again after
 * each write, so renames that overlap end on the last one.
 */
export const updatePrTitle = internalAction({
  args: {
    installationId: v.number(),
    repoOwner: v.string(),
    repoName: v.string(),
    prUrl: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const prNumber = extractPrNumber(args.prUrl);
    if (prNumber === null) return null;
    try {
      const octokit = await getInstallationOctokit(args.installationId);
      const target = {
        owner: args.repoOwner,
        repo: args.repoName,
        pull_number: prNumber,
      };
      const pr = await getPullRequest(octokit, target);
      if (pr.merged) return null;
      const readTitle = () =>
        ctx.runQuery(internal._github.prTitleSync.getOwnerTitle, {
          prUrl: args.prUrl,
        });
      let sent: string | null = null;
      for (
        let title = await readTitle();
        title !== null && title !== sent;
        title = await readTitle()
      ) {
        await patchPullRequest(octokit, target, { title: `Eva: ${title}` });
        sent = title;
      }
    } catch (error) {
      console.error(
        `[github] Failed to update PR title for ${args.prUrl}: ${errorMessage(error)}`,
      );
    }
    return null;
  },
});

export const convertPrToDraft = internalAction({
  args: {
    installationId: v.number(),
    repoOwner: v.string(),
    repoName: v.string(),
    prNumber: v.number(),
  },
  returns: v.boolean(),
  handler: async (_ctx, args) => {
    try {
      const octokit = await getInstallationOctokit(args.installationId);
      const pr = await getPullRequest(octokit, {
        owner: args.repoOwner,
        repo: args.repoName,
        pull_number: args.prNumber,
      });
      if (pr.draft) return true;
      await convertPullRequestToDraft(octokit, pr.node_id);
      console.log(
        `[github] Converted PR #${args.prNumber} back to draft (${args.repoOwner}/${args.repoName})`,
      );
      return true;
    } catch (error) {
      console.error(
        `[github] Failed to convert PR to draft: ${errorMessage(error)}`,
      );
      return false;
    }
  },
});

export const reopenPullRequest = internalAction({
  args: {
    installationId: v.number(),
    repoOwner: v.string(),
    repoName: v.string(),
    prNumber: v.number(),
    asReady: v.boolean(),
  },
  returns: v.boolean(),
  handler: async (_ctx, args) => {
    try {
      const octokit = await getInstallationOctokit(args.installationId);
      const target = {
        owner: args.repoOwner,
        repo: args.repoName,
        pull_number: args.prNumber,
      };
      const initial = await getPullRequest(octokit, target);
      if (initial.merged) {
        console.log(
          `[github] PR #${args.prNumber} is merged — cannot reopen (${args.repoOwner}/${args.repoName})`,
        );
        return false;
      }
      let pr = initial;
      if (pr.state === "closed") {
        pr = await patchPullRequest(octokit, target, { state: "open" });
        console.log(
          `[github] Reopened PR #${args.prNumber} (${args.repoOwner}/${args.repoName})`,
        );
      }
      await syncPullRequestDraftState(octokit, pr, args.asReady);
      if (args.asReady) await removeLegacyDraftLabel(octokit, target, pr);
      return true;
    } catch (error) {
      console.error(
        `[github] Failed to reopen PR: ${errorMessage(error)}`,
      );
      return false;
    }
  },
});

export const closePullRequest = internalAction({
  args: {
    installationId: v.number(),
    repoOwner: v.string(),
    repoName: v.string(),
    prNumber: v.number(),
  },
  returns: v.boolean(),
  handler: async (_ctx, args) => {
    try {
      const octokit = await getInstallationOctokit(args.installationId);
      const target = {
        owner: args.repoOwner,
        repo: args.repoName,
        pull_number: args.prNumber,
      };
      const pr = await getPullRequest(octokit, target);
      if (pr.state === "closed" || pr.merged) return true;
      await patchPullRequest(octokit, target, { state: "closed" });
      console.log(
        `[github] Closed PR #${args.prNumber} (${args.repoOwner}/${args.repoName})`,
      );
      return true;
    } catch (error) {
      console.error(
        `[github] Failed to close PR: ${errorMessage(error)}`,
      );
      return false;
    }
  },
});

export const markPrReadyForReview = internalAction({
  args: {
    installationId: v.number(),
    repoOwner: v.string(),
    repoName: v.string(),
    prNumber: v.number(),
  },
  returns: v.boolean(),
  handler: async (_ctx, args) => {
    try {
      const octokit = await getInstallationOctokit(args.installationId);
      const target = {
        owner: args.repoOwner,
        repo: args.repoName,
        pull_number: args.prNumber,
      };
      const pr = await getPullRequest(octokit, target);
      await removeLegacyDraftLabel(octokit, target, pr);
      if (!pr.draft) return true;
      await markPullRequestReadyForReview(octokit, pr.node_id);
      console.log(
        `[github] Marked PR #${args.prNumber} as ready for review (${args.repoOwner}/${args.repoName})`,
      );
      return true;
    } catch (error) {
      console.error(
        `[github] Failed to mark PR ready: ${errorMessage(error)}`,
      );
      return false;
    }
  },
});

export const refreshPullRequestBody = internalAction({
  args: {
    installationId: v.number(),
    repoOwner: v.string(),
    repoName: v.string(),
    branchName: v.string(),
    body: v.string(),
  },
  returns: v.string(),
  handler: async (_ctx, args) => {
    return await refreshPullRequestBodyWithGitHub(args);
  },
});

export const pollSessionDeploymentStatus = internalAction({
  args: deploymentAttempt,
  returns: v.null(),
  handler: async (ctx, args) => {
    let observation: typeof pollObservation.type = { kind: "waiting" };
    try {
      const octokit = await getInstallationOctokit(args.installationId);
      const snapshot = await fetchGitHubDeploymentSnapshot({
        repos: octokit.rest.repos,
        owner: args.repoOwner,
        repo: args.repoName,
        branch: args.branchName,
        deploymentProjectName: args.deploymentProjectName,
      });
      if (snapshot.kind === "status") {
        const { url, shouldKeepPolling } = await resolveStableDeploymentUrl(
          ctx,
          args.repoId,
          snapshot.perCommitUrl,
          args.attempt,
        );
        observation = {
          kind: "status",
          status: snapshot.mappedStatus,
          url,
          awaitingAlias: shouldKeepPolling,
        };
      }
      console.log(
        `[session-deployment-poll] session=${args.sessionId} branch=${args.branchName} attempt=${args.attempt} result=${snapshot.kind === "status" ? snapshot.mappedStatus : snapshot.kind}`,
      );
    } catch (error) {
      console.error(
        `[session-deployment-poll] session=${args.sessionId} attempt=${args.attempt}: ${errorMessage(error)}`,
      );
    }
    await ctx.runMutation(internal.sessions.updateDeploymentStatus, {
      ...args,
      observation,
    });
    return null;
  },
});
