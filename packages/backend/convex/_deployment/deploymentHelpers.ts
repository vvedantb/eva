"use node";

import type { GenericActionCtx } from "convex/server";
import type { DataModel, Id } from "../_generated/dataModel";
import { type deploymentStatusValidator } from "../validators";
import { resolveAllEnvVars } from "../envVarResolver";
import { fetchStableBranchAlias } from "../_deployment/vercel";
import { MAX_POLL_ATTEMPTS } from "./poll";

export type DeploymentStatus = typeof deploymentStatusValidator.type;

/** Maps a GitHub deployment state string to the internal DeploymentStatus enum. */
export function mapGitHubDeploymentState(state: string): DeploymentStatus {
  switch (state) {
    case "queued":
      return "queued";
    case "pending":
    case "in_progress":
    case "waiting":
      return "building";
    case "success":
      return "deployed";
    case "error":
    case "failure":
    case "inactive":
      return "error";
    default:
      return "building";
  }
}

/** Prefer a stable branch alias, then fall back to the per-commit URL near the retry limit. */
export async function resolveStableDeploymentUrl(
  ctx: GenericActionCtx<DataModel>,
  repoId: Id<"githubRepos">,
  perCommitUrl: string | undefined,
  attempt: number,
): Promise<{ url: string | undefined; shouldKeepPolling: boolean }> {
  if (!perCommitUrl) return { url: undefined, shouldKeepPolling: false };

  const envVars = await resolveAllEnvVars(ctx, repoId);
  const token = envVars.VERCEL_TOKEN;
  if (!token) {
    return { url: perCommitUrl, shouldKeepPolling: false };
  }
  const teamId = envVars.VERCEL_TEAM_ID;

  const alias = await fetchStableBranchAlias({
    perCommitHostname: perCommitUrl,
    token,
    teamId,
  });
  if (alias) {
    return { url: `https://${alias}`, shouldKeepPolling: false };
  }

  if (attempt < MAX_POLL_ATTEMPTS - 1) {
    return { url: undefined, shouldKeepPolling: true };
  }
  return { url: perCommitUrl, shouldKeepPolling: false };
}
