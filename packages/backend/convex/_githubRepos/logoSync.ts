"use node";

import { v } from "convex/values";
import { errorMessage } from "@vvedantb/server";
import { internalAction } from "../_generated/server";
import { internal } from "../_generated/api";
import { getInstallationOctokit } from "../githubAuth";
import {
  listBranchFiles,
  readFileAtRef,
  readFileBytesAtRef,
} from "../_github/contents";
import {
  INDEX_HTML,
  joinPath,
  logoContentType,
  logoRootCandidatePaths,
  logoSearchRoots,
} from "./logo";

const MAX_LOGO_BYTES = 512_000;
const MAX_INDEX_HTML_BYTES = 200_000;

type InstallationOctokit = Awaited<ReturnType<typeof getInstallationOctokit>>;
type LogoRepo = { owner: string; name: string; rootDirectory?: string };
type Logo = { path: string; bytes: Uint8Array };

async function findLogoOnBranch(
  octokit: InstallationOctokit,
  repo: LogoRepo,
  branch: string,
): Promise<Logo | null> {
  const files = await listBranchFiles(octokit, {
    owner: repo.owner,
    name: repo.name,
    branch,
  });
  if (files.kind === "missing-branch") return null;
  const mayExist = (path: string) =>
    files.kind === "truncated" || files.paths.has(path);
  const read = (path: string, maxBytes: number) => ({
    owner: repo.owner,
    name: repo.name,
    ref: branch,
    path,
    maxBytes,
  });

  for (const root of logoSearchRoots(repo.rootDirectory)) {
    const indexPath = joinPath(root, INDEX_HTML);
    const indexHtml = mayExist(indexPath)
      ? (
          await readFileAtRef(octokit, read(indexPath, MAX_INDEX_HTML_BYTES))
        ).contents
      : null;
    for (const path of logoRootCandidatePaths(root, indexHtml)) {
      if (!mayExist(path)) continue;
      const bytes = await readFileBytesAtRef(
        octokit,
        read(path, MAX_LOGO_BYTES),
      );
      if (bytes && bytes.length > 0) return { path, bytes };
    }
  }
  return null;
}

async function findLogo(
  octokit: InstallationOctokit,
  repo: LogoRepo,
  branch: string,
): Promise<Logo | null> {
  const logo = await findLogoOnBranch(octokit, repo, branch);
  if (logo) return logo;
  const { data } = await octokit.rest.repos.get({
    owner: repo.owner,
    repo: repo.name,
  });
  if (data.default_branch === branch) return null;
  return await findLogoOnBranch(octokit, repo, data.default_branch);
}

/**
 * Store the app's favicon as its logo, or clear the logo when none is found.
 * Unchanged bytes are a no-op, so reruns are safe.
 */
export const syncLogo = internalAction({
  args: { repoId: v.id("githubRepos") },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const readAt = Date.now();
    const target = await ctx.runQuery(
      internal._githubRepos.logo.getLogoSyncTarget,
      { repoId: args.repoId },
    );
    if (!target) return null;
    const label = `${target.owner}/${target.name}@${target.ref}:${target.rootDirectory ?? "."}`;

    let found: Logo | null;
    try {
      const octokit = await getInstallationOctokit(target.installationId);
      found = await findLogo(octokit, target, target.ref);
    } catch (error) {
      console.error(`[logo] sync ${label} failed: ${errorMessage(error)}`);
      return null;
    }

    const storageId =
      found === null
        ? null
        : await ctx.storage.store(
            new Blob([new Uint8Array(found.bytes)], {
              type: logoContentType(found.path) ?? "application/octet-stream",
            }),
          );
    await ctx.runMutation(internal._githubRepos.logo.applyLogo, {
      repoId: args.repoId,
      storageId,
      readAt,
    });
    return null;
  },
});
