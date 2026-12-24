"use node";

import { getInstallationOctokit } from "../githubAuth";
import { hasLegacyDraftLabel, LEGACY_DRAFT_LABEL } from "./prLabels";
import { getPullRequest } from "./pullRequestWrite";
import { errorMessage } from "@vvedantb/server";

type InstallationOctokit = Awaited<ReturnType<typeof getInstallationOctokit>>;

export type PullRequestTarget = {
  owner: string;
  repo: string;
  pull_number: number;
};

const MARK_READY_MUTATION = `mutation($id: ID!) {
  markPullRequestReadyForReview(input: { pullRequestId: $id }) {
    pullRequest { isDraft }
  }
}`;

async function removeLegacyDraftLabel(
  octokit: InstallationOctokit,
  target: PullRequestTarget,
  pr: { labels: { name?: string }[] },
): Promise<void> {
  if (!hasLegacyDraftLabel(pr.labels)) return;
  try {
    await octokit.rest.issues.removeLabel({
      owner: target.owner,
      repo: target.repo,
      issue_number: target.pull_number,
      name: LEGACY_DRAFT_LABEL,
    });
  } catch (error) {
    console.error(
      `[github] Failed to remove legacy draft label from PR #${target.pull_number} (${target.owner}/${target.repo}): ${errorMessage(error)}`,
    );
  }
}

/** Takes an open PR out of draft on GitHub. A merged PR stays as it is. */
export async function markPrReady(
  installationId: number,
  target: PullRequestTarget,
): Promise<void> {
  const label = `PR #${target.pull_number} (${target.owner}/${target.repo})`;
  try {
    const octokit = await getInstallationOctokit(installationId);
    const pr = await getPullRequest(octokit, target);
    if (pr.merged) return;
    await removeLegacyDraftLabel(octokit, target, pr);
    if (pr.draft) await octokit.graphql(MARK_READY_MUTATION, { id: pr.node_id });
    console.log(`[github] Marked ${label} ready`);
  } catch (error) {
    console.error(`[github] Failed to mark ${label} ready: ${errorMessage(error)}`);
  }
}
