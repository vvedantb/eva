"use node";

import { v } from "convex/values";
import type { GenericActionCtx } from "convex/server";
import { internalAction } from "../_generated/server";
import { internal } from "../_generated/api";
import type { DataModel, Id } from "../_generated/dataModel";
import { execHandle, getSandboxHandle } from "./helpers";
import { sandboxStillWanted } from "./execution";
import {
  cloneRepoInto,
  dependenciesInstalledCommand,
  installDependencies,
  installPythonDependencies,
  runLoggedGitStep,
} from "./git";
import { detectPackageManager } from "./devServer";
import { ensureGitCredentialHelper } from "./gitCredentials";
import { writeSandboxFile } from "./sandboxFiles";
import { linkedRepoDir, primaryLinkPath } from "./workspaceLayout";
import { formatEnvFile } from "./envFile";
import { checkoutLinkedRepoBranch } from "./linkedRepoBranch";
import { launchLinkedRepoDevServerInVercelConsole } from "../_pty/launchDevServerInVercelConsole";
import { resolveEnvVars } from "../envVarResolver";
import { type ProgressStep, startupProgress } from "./startupProgress";
import { sandboxOwnerKey, sandboxStartupEntityId } from "@eva/shared";

type ActionCtx = GenericActionCtx<DataModel>;

function logLinkedRepo(message: string): void {
  console.log(`[sandbox][linkedRepos] ${message}`);
}

async function setLinkedRepoProgress(
  ctx: ActionCtx,
  sessionId: Id<"sessions">,
  steps: ProgressStep[],
): Promise<void> {
  await ctx.runMutation(internal.streaming.internalSet, {
    entityId: sandboxStartupEntityId({ kind: "session", sessionId }),
    currentActivity: JSON.stringify(steps),
  });
}

export const prepareLinkedRepo = internalAction({
  args: {
    sessionId: v.id("sessions"),
    sessionRepoId: v.id("sessionRepos"),
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const details = `sessionId=${args.sessionId}, sessionRepoId=${args.sessionRepoId}`;
    await runLoggedGitStep("prepareLinkedRepo", details, async () => {
      const [row, primaryRepo, stillWanted] = await Promise.all([
        ctx.runQuery(internal.sessions.getSessionRepoInternal, {
          id: args.sessionRepoId,
        }),
        ctx.runQuery(internal.githubRepos.getInternal, { id: args.repoId }),
        sandboxStillWanted(ctx, args.sandboxId, args.sessionId),
      ]);
      if (!row) {
        logLinkedRepo(
          `prepareLinkedRepo: sessionRepos row gone, skipping (${details})`,
        );
        return;
      }
      if (!primaryRepo) {
        throw new Error(
          `prepareLinkedRepo: primary repo ${args.repoId} not found`,
        );
      }
      if (!stillWanted) {
        logLinkedRepo(
          `prepareLinkedRepo: sandbox stopped, skipping (${details})`,
        );
        return;
      }
      const sandbox = await getSandboxHandle(ctx, args.repoId, args.sandboxId);

      await execHandle(
        sandbox,
        `mkdir -p /tmp/workspace && ln -sfn /tmp/repo ${primaryLinkPath(primaryRepo.name)}`,
        10,
        "/",
      );

      await ensureGitCredentialHelper(
        ctx,
        sandbox,
        primaryRepo.installationId,
        { owner: primaryRepo.owner, name: primaryRepo.name },
        [row.installationId],
      );

      const hasGitDir =
        (
          await execHandle(
            sandbox,
            `test -d ${linkedRepoDir(row.name)}/.git && echo yes || echo no`,
            10,
            "/",
          )
        ).trim() === "yes";
      const freshlyCloned = !hasGitDir;
      const completed: ProgressStep[] = [];
      const cloneLabel = `Cloning ${row.name}...`;
      const installLabel = `Installing ${row.name} dependencies...`;
      const plan =
        freshlyCloned && row.installDependencies
          ? [cloneLabel, installLabel]
          : [cloneLabel];
      await setLinkedRepoProgress(
        ctx,
        args.sessionId,
        startupProgress(completed, cloneLabel, plan),
      );
      if (!hasGitDir) {
        await cloneRepoInto(
          sandbox,
          row.installationId,
          row.owner,
          row.name,
          row.path,
        );
      } else {
        await execHandle(
          sandbox,
          `cd ${row.path} && git fetch origin ${row.baseBranch}`,
          120,
          "/",
        );
      }
      await checkoutLinkedRepoBranch(sandbox, row);
      completed.push({ type: "tool", label: cloneLabel, status: "complete" });

      if (row.installDependencies) {
        const installed =
          (
            await execHandle(
              sandbox,
              dependenciesInstalledCommand(row.path),
              10,
              "/",
            )
          ).trim() === "yes";
        if (!installed) {
          await setLinkedRepoProgress(
            ctx,
            args.sessionId,
            startupProgress(completed, installLabel, plan),
          );
          const pm = await detectPackageManager(sandbox, "", row.path);
          logLinkedRepo(
            `prepareLinkedRepo: detected package manager "${pm}" for ${row.owner}/${row.name}`,
          );
          await installDependencies(sandbox, pm, row.path);
          await installPythonDependencies(sandbox, row.path);
          completed.push({
            type: "tool",
            label: installLabel,
            status: "complete",
          });
        }
      }
      await setLinkedRepoProgress(ctx, args.sessionId, completed);

      const envVars = await resolveEnvVars(ctx, row.repoId);
      const envFileContent = formatEnvFile(envVars);
      if (envFileContent) {
        const envPath = `${row.path}/.env.eva`;
        await writeSandboxFile(sandbox, envPath, envFileContent);
        await execHandle(sandbox, `chmod 600 ${envPath}`, 10, "/");
      }

      await ctx.runMutation(internal.sessions.patchSessionRepo, {
        id: row._id,
        clonedAt: Date.now(),
      });

      const setupNeverFinished = row.clonedAt === undefined;
      if (
        (freshlyCloned || setupNeverFinished) &&
        row.devCommand &&
        row.devPort !== undefined
      ) {
        await launchLinkedRepoDevServerInVercelConsole(
          sandbox,
          `${sandboxOwnerKey({ kind: "session", sessionId: args.sessionId })}-${row.name}`,
          row.path,
          row.devCommand,
          row.devPort,
        );
      }
    });
    return null;
  },
});
