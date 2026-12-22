import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { resolveSessionBaseBranch } from "./baseBranch";
import { linkedRepoDir } from "../_sandbox_runtime/workspaceLayout";

/** Adds a session's linked repos (`sessionRepos` rows) on its branch. */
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
