"use node";

import { v } from "convex/values";
import { errorMessage } from "@vvedantb/server";
import { internalAction } from "../_generated/server";
import { internal } from "../_generated/api";
import { getInstallationOctokit } from "../githubAuth";
import { readFileAtRef, readFileBytesAtRef } from "../_github/contents";
import { INDEX_HTML, logoCandidatePaths, logoContentType } from "./logo";

const MAX_LOGO_BYTES = 512_000;
const MAX_INDEX_HTML_BYTES = 200_000;

/**
 * Store the app's favicon from its base branch as its logo, or clear the logo
 * when none is found. Unchanged bytes are a no-op, so reruns are safe.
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

    let found: { path: string; bytes: Uint8Array } | null = null;
    try {
      const octokit = await getInstallationOctokit(target.installationId);
      const read = (path: string, maxBytes: number) => ({
        owner: target.owner,
        name: target.name,
        ref: target.ref,
        path,
        maxBytes,
      });
      const indexHtml = await readFileAtRef(
        octokit,
        read(
          target.rootDirectory
            ? `${target.rootDirectory}/${INDEX_HTML}`
            : INDEX_HTML,
          MAX_INDEX_HTML_BYTES,
        ),
      );
      for (const path of logoCandidatePaths(
        target.rootDirectory,
        indexHtml.contents,
      )) {
        const bytes = await readFileBytesAtRef(
          octokit,
          read(path, MAX_LOGO_BYTES),
        );
        if (bytes && bytes.length > 0) {
          found = { path, bytes };
          break;
        }
      }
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
