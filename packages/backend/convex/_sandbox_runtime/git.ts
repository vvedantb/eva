"use node";

import type { GenericActionCtx } from "convex/server";
import { quote } from "shell-quote";
import { formatDurationMsShort } from "@eva/shared/duration";
import { redactSecrets } from "@eva/shared/redactSecrets";
import {
  AUTO_PUBLISH_BRANCH_GIT_CONFIG,
  CHAT_BRANCH_GIT_CONFIG,
  COMMIT_EXCLUDE_PATHSPECS,
  READ_ONLY_CHECKOUT_GIT_CONFIG,
} from "@eva/shared/gitDefaults";
import { OWN_FOLDER_MARKER } from "@eva/shared/ownFolder";
import {
  isEvaOwnedBranch,
  planBranchPublish,
  type CheckoutFacts,
  type PublishPlan,
} from "@eva/shared/branchPublish";
import {
  mintSandboxGitToken,
  SANDBOX_GIT_WRITE,
  type SandboxGitAccess,
} from "../githubAuth";
import type { DataModel, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { aveSandboxEnv } from "../_ave/sandboxEnv";
import { resolveSandboxCredentials } from "../envVarResolver";
import { SandboxSnapshotMissingError } from "../_sandbox/provider";
import { isOwnFolderSandbox } from "../_sandbox/sandboxRef";
import type {
  SandboxClient,
  SandboxHandle,
  SandboxMount,
} from "../_sandbox/provider";
import {
  execHandle,
  LEGACY_WORKSPACE_DIR,
  WORKSPACE_DIR,
  SNAPSHOT_SANDBOX_READY_TIMEOUT_SECONDS,
  DEFAULT_SANDBOX_READY_TIMEOUT_SECONDS,
  RESUME_READY_TIMEOUT_SECONDS,
  bootstrapVercelDocker,
  ensureSandboxRunning,
  withTimeout,
  workspaceDirShell,
} from "./helpers";
import {
  detectPackageManager,
  installPythonDependenciesBestEffort,
} from "./devServer";
import { WORKSPACE_ROOT } from "./workspaceLayout";
import { isSandboxGoneError } from "./sandboxErrors";
import { writeSandboxFile } from "./sandboxFiles";
import {
  configureGitCredentialHelper,
  deleteSandboxAndCredentials,
  ensureGitCredentialHelper,
  prepareRuntimeDirectory,
  writeGitCredentialFiles,
} from "./gitCredentials";
import { isMissingRemoteRefFetchFailure } from "../_git/remoteRef";
import { gitRemoteAuthPrefix } from "./gitRemoteCommand";
import {
  parseGitNameOnlyList,
  rewrittenBranchIsOwnHistory,
  rewrittenBranchPublishError,
} from "./divergedPublish";
import { ensureSwapFile } from "./swap";
import { PACKAGE_HELPER_SCRIPT, pkgInstall } from "./packageManager";
import {
  AGENT_CLI_PATH_LINE,
  COREPACK_SANDBOX_ENV,
  EVA_ENV_FILE,
  RUNTIME_ENV,
  RUNTIME_ENV_LOADER,
  ensureEvaEnvInteractiveHookScript,
  renderEvaEnvFile,
} from "../_sandbox/evaEnvFile";
import {
  DRIVE_CACHE_ENV,
  DRIVE_CACHE_READER,
  DRIVE_CACHE_ROOT,
  DRIVE_CACHE_WRITER,
  DRIVE_MOUNT_PATH,
  driveCacheSetupScript,
  type DriveCacheRole,
} from "../_sandbox/driveCache";
import { buildSandboxLabels } from "../_sandbox/tags";
import type { SessionSandboxProfile } from "../_sessions/owner";
import { errorMessage } from "@vvedantb/server";
import { sleep } from "../_shared/async";

type ActionCtx = GenericActionCtx<DataModel>;

export type SandboxLifecycle = {
  autoStopInterval: number;
  autoArchiveInterval?: number;
  autoDeleteInterval?: number;
  ephemeral?: boolean;
  labels?: Record<string, string>;
};

export type RepoSyncStrategy =
  | { mode: "all" }
  | { mode: "branches"; branchNames: string[] }
  | { mode: "none" };

const SESSION_LIFECYCLE: SandboxLifecycle = {
  autoStopInterval: 24 * 60,
  autoArchiveInterval: 1 * 24 * 60,
};

const EPHEMERAL_LIFECYCLE: SandboxLifecycle = {
  autoStopInterval: 24 * 60,
  ephemeral: true,
};

export { SESSION_LIFECYCLE, EPHEMERAL_LIFECYCLE };

const REPO_CLONE_TIMEOUT_SECONDS = 300;
const PNPM_INSTALL_TIMEOUT_SECONDS = 900;
const YARN_INSTALL_TIMEOUT_SECONDS = 900;
const NPM_INSTALL_TIMEOUT_SECONDS = 900;

function logGit(message: string): void {
  console.log(`[sandbox][git] ${message}`);
}

function isSandboxExecTimeout(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    (lower.includes("sandbox exec") && lower.includes("timed out")) ||
    lower.includes("command execution timeout")
  );
}

async function cleanupTimedOutGitState(sandbox: SandboxHandle): Promise<void> {
  if (isOwnFolderSandbox(sandbox.id)) return;
  logGit(
    "cleanupTimedOutGitState: killing stale git processes and removing lock files",
  );
  try {
    const workspaceDir = workspaceDirShell();
    await execHandle(
      sandbox,
      `pkill -9 -f '^git($| )' 2>/dev/null || true; rm -f ${workspaceDir}/.git/index.lock ${workspaceDir}/.git/HEAD.lock ${workspaceDir}/.git/FETCH_HEAD.lock ${workspaceDir}/.git/ORIG_HEAD.lock 2>/dev/null || true`,
      10,
      "/",
    );
    logGit("cleanupTimedOutGitState: cleanup completed");
  } catch (error) {
    logGit(
      `cleanupTimedOutGitState: cleanup failed (best-effort): ${errorMessage(error)}`,
    );
  }
}

const SANDBOX_GIT_LOCK_PATH = "/tmp/eva-git.lock";

function withSandboxGitLock(command: string, timeoutSeconds: number): string {
  return `flock -w ${Math.max(1, timeoutSeconds - 1)} ${SANDBOX_GIT_LOCK_PATH} bash -c ${quote([command])}`;
}

async function execGitCommand(
  sandbox: SandboxHandle,
  command: string,
  timeoutSeconds: number,
): Promise<string> {
  const sanitized = redactSecrets(command);
  const startedAt = Date.now();
  logGit(`exec [timeout=${timeoutSeconds}s]: ${sanitized}`);
  try {
    const result = await execHandle(
      sandbox,
      withSandboxGitLock(command, timeoutSeconds),
      timeoutSeconds,
    );
    logGit(
      `exec completed in ${formatDurationMsShort(Date.now() - startedAt)}: ${sanitized}`,
    );
    return result;
  } catch (error) {
    const elapsed = Date.now() - startedAt;
    const message = errorMessage(error);
    logGit(
      `exec failed after ${formatDurationMsShort(elapsed)} [timeout=${timeoutSeconds}s]: ${sanitized} — ${redactSecrets(message)}`,
    );
    if (isSandboxExecTimeout(message)) {
      await cleanupTimedOutGitState(sandbox);
    }
    throw error;
  }
}

const SDK_TIMEOUT_BUFFER_MS = 15_000;

async function execSdkGitOperation<T>(
  sandbox: SandboxHandle,
  label: string,
  fn: () => Promise<T>,
  timeoutSeconds: number,
): Promise<T> {
  const startedAt = Date.now();
  logGit(`sdk [timeout=${timeoutSeconds}s]: ${label}`);
  try {
    const result = await withTimeout(
      fn(),
      timeoutSeconds * 1000 + SDK_TIMEOUT_BUFFER_MS,
      `sdk ${label} (${timeoutSeconds}s)`,
    );
    logGit(
      `sdk completed in ${formatDurationMsShort(Date.now() - startedAt)}: ${label}`,
    );
    return result;
  } catch (error) {
    const elapsed = Date.now() - startedAt;
    const message = errorMessage(error);
    logGit(
      `sdk failed after ${formatDurationMsShort(elapsed)} [timeout=${timeoutSeconds}s]: ${label} — ${message}`,
    );
    if (isSandboxExecTimeout(message)) {
      await cleanupTimedOutGitState(sandbox);
    }
    throw error;
  }
}

export async function runLoggedGitStep<T>(
  label: string,
  details: string,
  fn: () => Promise<T>,
): Promise<T> {
  const startedAt = Date.now();
  logGit(`${label} started${details ? ` (${details})` : ""}`);
  try {
    const result = await fn();
    logGit(
      `${label} completed in ${formatDurationMsShort(Date.now() - startedAt)}${details ? ` (${details})` : ""}`,
    );
    return result;
  } catch (error) {
    logGit(
      `${label} failed after ${formatDurationMsShort(Date.now() - startedAt)}${details ? ` (${details})` : ""}: ${errorMessage(error)}`,
    );
    throw error;
  }
}

function normalizeBranchNames(branchNames: string[]): string[] {
  const normalized: string[] = [];
  for (const branchName of branchNames) {
    const trimmed = branchName.trim();
    if (trimmed.length === 0 || normalized.includes(trimmed)) {
      continue;
    }
    normalized.push(trimmed);
  }
  return normalized;
}

function isSafeBranchName(branchName: string): boolean {
  return /^[^\s\\:?*[~^]+$/.test(branchName) && !branchName.includes("..");
}

export function isTransientTransportError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    isSandboxExecTimeout(message) ||
    lower.includes("status code 502") ||
    lower.includes("status code 503") ||
    lower.includes("status code 504") ||
    lower.includes("fetch failed") ||
    lower.includes("econnreset") ||
    lower.includes("econnrefused") ||
    lower.includes("etimedout") ||
    lower.includes("socket hang up") ||
    lower.includes("gnutls recv error") ||
    lower.includes("tls connection was non-properly terminated") ||
    lower.includes("remote end hung up unexpectedly") ||
    lower.includes("connection reset by peer") ||
    lower.includes("rpc failed") ||
    lower.includes("early eof") ||
    lower.includes("http/2 stream")
  );
}

export function isRetryableGitNetworkError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    isTransientTransportError(message) ||
    lower.includes("internal server error") ||
    lower.includes("status code 500") ||
    lower.includes("status code 401") ||
    lower.includes("http 401") ||
    lower.includes("authentication failed") ||
    lower.includes("could not read username")
  );
}

export function isRetryableSessionStepError(message: string): boolean {
  return (
    isTransientTransportError(message) ||
    message.toLowerCase().includes("network")
  );
}

function isNonFastForwardPushError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("non-fast-forward") ||
    lower.includes("stale info") ||
    lower.includes("fetch first") ||
    (lower.includes("[rejected]") && lower.includes("failed to push"))
  );
}

export async function retryGitNetworkOperation<T>(
  label: string,
  details: string,
  fn: () => Promise<T>,
  {
    maxAttempts = 3,
    delayStepMs = 1000,
    isRetryable = isRetryableGitNetworkError,
  }: {
    maxAttempts?: number;
    delayStepMs?: number;
    isRetryable?: (message: string) => boolean;
  } = {},
): Promise<T> {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const result = await fn();
      if (attempt > 1) {
        logGit(
          `${label} recovered on retry ${attempt}/${maxAttempts}${details ? ` (${details})` : ""}`,
        );
      }
      return result;
    } catch (error) {
      const message = errorMessage(error);
      const shouldRetry = attempt < maxAttempts && isRetryable(message);
      if (!shouldRetry) {
        throw error;
      }
      const delayMs = delayStepMs * attempt;
      logGit(
        `${label} retrying in ${delayMs}ms after attempt ${attempt}/${maxAttempts}${details ? ` (${details})` : ""}: ${message}`,
      );
      await sleep(delayMs);
    }
  }
  throw new Error(
    `${label} failed without returning a result${details ? ` (${details})` : ""}`,
  );
}

export async function installRuntimeEnv(
  sandbox: SandboxHandle,
  installationId: number,
  env: Record<string, string>,
) {
  await prepareRuntimeDirectory(sandbox);
  await writeRuntimeEnvFiles(sandbox, installationId, env);
}

async function writeRuntimeEnvFiles(
  sandbox: SandboxHandle,
  installationId: number,
  env: Record<string, string>,
) {
  const shellEnv = { ...env };
  delete shellEnv.CODEX_AUTH_JSON;
  delete shellEnv.CODEX_AUTH_JSON_BASE64;
  await Promise.all([
    writeSandboxFile(sandbox, RUNTIME_ENV, renderEvaEnvFile(shellEnv)),
    writeSandboxFile(
      sandbox,
      EVA_ENV_FILE,
      renderEvaEnvFile({
        VNC_RESOLUTION: "1920x1080",
        ...COREPACK_SANDBOX_ENV,
        ...DRIVE_CACHE_ENV,
        ...(isOwnFolderSandbox(sandbox.id) ? OWN_FOLDER_ENV : {}),
        INSTALLATION_ID: String(installationId),
      }) + RUNTIME_ENV_LOADER + AGENT_CLI_PATH_LINE,
    ),
  ]);
}

async function sandboxHoldsRepo(
  ctx: ActionCtx,
  sandboxId: string,
): Promise<boolean> {
  return !(await ctx.runQuery(internal._ave.session.isAveSandbox, { sandboxId }));
}

export async function restoreRuntimeCredentials(
  ctx: ActionCtx,
  sandbox: SandboxHandle,
  repoId: Id<"githubRepos">,
) {
  const [repo, { sandboxEnvVars }, holdsRepo] = await Promise.all([
    ctx.runQuery(internal.githubRepos.getInternal, { id: repoId }),
    resolveSandboxCredentials(ctx, repoId),
    sandboxHoldsRepo(ctx, sandbox.id),
  ]);
  if (!repo) throw new Error("Missing sandbox repository");
  if (!holdsRepo) {
    await installRuntimeEnv(
      sandbox,
      repo.installationId,
      aveSandboxEnv(sandboxEnvVars),
    );
    return;
  }
  await prepareRuntimeDirectory(sandbox);
  await Promise.all([
    writeRuntimeEnvFiles(sandbox, repo.installationId, {
      ...sandboxEnvVars,
      REPO_ID: repoId,
    }),
    writeGitCredentialFiles(ctx, sandbox, repo.installationId, repo),
  ]);
  await configureGitCredentialHelper(sandbox);
}

async function createSandbox(
  client: SandboxClient,
  gitAccess: SandboxGitAccess,
  installationId: number,
  sandboxEnvVars: Record<string, string>,
  lifecycle: SandboxLifecycle,
  snapshotName?: string,
  readyTimeoutSeconds?: number,
  onSandboxAcquired?: (sandbox: SandboxHandle) => Promise<void>,
  forkFrom?: string,
  driveCacheRole: DriveCacheRole = DRIVE_CACHE_READER,
  profile?: SessionSandboxProfile,
): Promise<SandboxHandle> {
  const repoId = sandboxEnvVars.REPO_ID;
  const driveMountMode: SandboxMount["mode"] =
    driveCacheRole === DRIVE_CACHE_WRITER ? "read-write" : "snapshot";
  const details = [
    `installation=${installationId}`,
    forkFrom ? `forkFrom=${forkFrom}` : "forkFrom=none",
    snapshotName ? `snapshot=${snapshotName}` : "snapshot=none",
    lifecycle.ephemeral ? "ephemeral=true" : "ephemeral=false",
    `driveCache=${repoId ? driveCacheRole : "none"}`,
  ].join(", ");
  return await runLoggedGitStep("createSandbox", details, async () => {
    const timeoutSeconds =
      readyTimeoutSeconds ??
      (snapshotName || forkFrom
        ? SNAPSHOT_SANDBOX_READY_TIMEOUT_SECONDS
        : DEFAULT_SANDBOX_READY_TIMEOUT_SECONDS);

    const sandbox = await client.create({
      snapshot: snapshotName,
      ...(forkFrom ? { forkFrom } : {}),
      ports: profile?.ports ? [...profile.ports] : undefined,
      envVars: {
        VNC_RESOLUTION: "1920x1080",
        ...sandboxEnvVars,
      },
      lifecycle: {
        autoStopMinutes: lifecycle.autoStopInterval,
        autoArchiveMinutes: lifecycle.autoArchiveInterval,
        autoDeleteMinutes: lifecycle.autoDeleteInterval,
        ephemeral: lifecycle.ephemeral,
        labels: buildSandboxLabels({
          ephemeral: lifecycle.ephemeral,
          labels: lifecycle.labels,
          repoId: sandboxEnvVars.REPO_ID,
        }),
      },
      readyTimeoutSeconds: timeoutSeconds,
      ...(profile?.vcpus !== undefined ? { vcpus: profile.vcpus } : {}),
      computerId: profile?.computerId,
      ownFolder: profile?.ownFolder,
      mounts: repoId
        ? [
            {
              path: DRIVE_MOUNT_PATH,
              volumeKey: repoId,
              mode: driveMountMode,
            },
          ]
        : undefined,
    });
    logGit(
      `createSandbox: created id=${sandbox.id}, cpu=${sandbox.cpu}, memory=${sandbox.memory}, disk=${sandbox.disk}`,
    );
    try {
      const env =
        gitAccess.kind === "none"
          ? sandboxEnvVars
          : {
              ...sandboxEnvVars,
              GITHUB_TOKEN: (await mintSandboxGitToken(installationId, gitAccess))
                .token,
            };
      await runLoggedGitStep("createSandbox.writeEvaEnv", sandbox.id, () =>
        installRuntimeEnv(sandbox, installationId, env),
      );
      if (onSandboxAcquired) {
        await onSandboxAcquired(sandbox);
      }
      const appSlug = process.env.GITHUB_APP_SLUG;
      const botUserId = process.env.GITHUB_BOT_USER_ID;
      if (!appSlug || !botUserId) {
        throw new Error(
          "GITHUB_APP_SLUG and GITHUB_BOT_USER_ID must be set in Convex env",
        );
      }
      await Promise.all([
        runLoggedGitStep("createSandbox.driveCache", sandbox.id, () =>
          execHandle(sandbox, driveCacheSetupScript(), 60, "/"),
        ),
        runLoggedGitStep("createSandbox.ensureSwap", sandbox.id, () =>
          ensureSwapFile(sandbox),
        ),
        runLoggedGitStep(
          "createSandbox.ensureEvaEnvInteractiveHook",
          sandbox.id,
          () =>
            execHandle(sandbox, ensureEvaEnvInteractiveHookScript(), 30, "/"),
        ).catch((hookError) => {
          console.warn(
            `[sandbox][git] createSandbox.ensureEvaEnvInteractiveHook failed on ${sandbox.id} (continuing): ${errorMessage(hookError)}`,
          );
        }),
        runLoggedGitStep("createSandbox.ensureJq", sandbox.id, () =>
          execHandle(
            sandbox,
            `${PACKAGE_HELPER_SCRIPT}\ncommand -v jq >/dev/null 2>&1 || ${pkgInstall("jq")} || true`,
            120,
          ),
        ),
        runLoggedGitStep("createSandbox.gitConfig", sandbox.id, () =>
          execHandle(
            sandbox,
            [
              `git config --global user.name "${appSlug}[bot]"`,
              `git config --global user.email "${botUserId}+${appSlug}[bot]@users.noreply.github.com"`,
              "git config --global --add safe.directory '*'",
              "git config --global pull.rebase true",
            ].join(" && "),
            10,
          ),
        ),
      ]);

      return sandbox;
    } catch (error) {
      console.warn(
        `[sandbox][git] createSandbox: post-create setup failed for ${sandbox.id}; deleting orphan: ${errorMessage(error)}`,
      );
      try {
        await sandbox.delete();
      } catch (deleteError) {
        console.warn(
          `[sandbox][git] createSandbox: orphan delete failed for ${sandbox.id}: ${errorMessage(deleteError)}`,
        );
      }
      throw error;
    }
  });
}

function bareGitHubRepoUrl(owner: string, name: string): string {
  return `https://github.com/${owner}/${name}.git`;
}

export type FetchOriginResult = {
  fetched: boolean;
};

export async function fetchOrigin(
  sandbox: SandboxHandle,
  owner: string,
  name: string,
  ref?: string,
  opts?: {
    prune?: boolean;
    timeoutSeconds?: number;
    retryAttempts?: number;
  },
): Promise<FetchOriginResult> {
  const details = `${owner}/${name}, ref=${ref ?? "all"}, prune=${
    opts?.prune === false ? "false" : "true"
  }`;
  return await runLoggedGitStep("fetchOrigin", details, async () => {
    assertEvaCheckout(sandbox);
    const repoUrl = bareGitHubRepoUrl(owner, name);
    const workspaceDir = workspaceDirShell();
    const pruneArg = opts?.prune === false ? "" : " --prune";
    const refArg = ref ? ` ${quote([ref])}` : "";
    try {
      await retryGitNetworkOperation(
        "fetchOrigin",
        details,
        async () => {
          await execGitCommand(
            sandbox,
            `${gitRemoteAuthPrefix(workspaceDir, repoUrl)} git fetch --no-tags${pruneArg} origin${refArg}`,
            opts?.timeoutSeconds ?? 240,
          );
        },
        { maxAttempts: opts?.retryAttempts },
      );
      return { fetched: true };
    } catch (error) {
      if (ref && isMissingRemoteRefFetchFailure(error)) {
        logGit(
          `fetchOrigin: remote ref ${ref} is missing — continuing without it`,
        );
        return { fetched: false };
      }
      throw error;
    }
  });
}

export async function fetchBranchRefs(
  sandbox: SandboxHandle,
  owner: string,
  name: string,
  branchNames: string[],
  opts?: {
    prune?: boolean;
    timeoutSeconds?: number;
    retryAttempts?: number;
    workspaceDir?: string;
  },
): Promise<string[]> {
  const details = `${owner}/${name}, branches=${branchNames.join(",")}, timeout=${opts?.timeoutSeconds ?? 240}`;
  return await runLoggedGitStep("fetchBranchRefs", details, async () => {
    assertEvaCheckout(sandbox, opts?.workspaceDir);
    const normalized = normalizeBranchNames(branchNames);
    if (normalized.length === 0) {
      return [];
    }
    const repoUrl = bareGitHubRepoUrl(owner, name);
    const pruneArg = opts?.prune === false ? "" : " --prune";
    const timeoutSeconds = opts?.timeoutSeconds ?? 240;
    const workspaceDir = opts?.workspaceDir ?? workspaceDirShell();
    const refspecs = normalized.map(
      (b) => `+refs/heads/${b}:refs/remotes/origin/${b}`,
    );
    const refspecArgs = refspecs.map((r) => quote([r])).join(" ");
    const setupAndFetch = `${gitRemoteAuthPrefix(workspaceDir, repoUrl)} git fetch --no-tags${pruneArg} origin`;
    return await retryGitNetworkOperation(
      "fetchBranchRefs",
      details,
      async () => {
        try {
          await execGitCommand(
            sandbox,
            `${setupAndFetch} ${refspecArgs}`,
            timeoutSeconds,
          );
          return normalized;
        } catch (error) {
          if (!isMissingRemoteRefFetchFailure(error)) {
            throw error;
          }
          const fetchedBranches: string[] = [];
          for (const [index, refspec] of refspecs.entries()) {
            if (
              index === refspecs.length - 1 &&
              fetchedBranches.length === index
            ) {
              break;
            }
            try {
              await execGitCommand(
                sandbox,
                `${setupAndFetch} ${quote([refspec])}`,
                timeoutSeconds,
              );
              const fetchedBranch = normalized[index];
              if (fetchedBranch) {
                fetchedBranches.push(fetchedBranch);
              }
            } catch (e) {
              if (!isMissingRemoteRefFetchFailure(e)) {
                throw e;
              }
            }
          }
          return fetchedBranches;
        }
      },
      { maxAttempts: opts?.retryAttempts },
    );
  });
}

export async function syncRepo(
  sandbox: SandboxHandle,
  owner: string,
  name: string,
  strategy: RepoSyncStrategy,
): Promise<void> {
  const details =
    strategy.mode === "branches"
      ? `${owner}/${name}, strategy=branches(${strategy.branchNames.join(",")})`
      : `${owner}/${name}, strategy=${strategy.mode}`;
  await runLoggedGitStep("syncRepo", details, async () => {
    if (strategy.mode === "none") {
      return;
    }
    if (strategy.mode === "all") {
      await fetchOrigin(sandbox, owner, name, undefined, {
        prune: true,
        timeoutSeconds: 180,
      });
      return;
    }
    await fetchBranchRefs(sandbox, owner, name, strategy.branchNames, {
      prune: false,
      timeoutSeconds: 120,
    });
  });
}

async function remoteTrackingBranchExists(
  sandbox: SandboxHandle,
  branch: string,
): Promise<boolean> {
  const workspaceDir = workspaceDirShell();
  const result = (
    await execGitCommand(
      sandbox,
      `cd ${workspaceDir} && git rev-parse --verify --quiet refs/remotes/origin/${quote([branch])} >/dev/null 2>&1 && printf yes || printf no`,
      10,
    )
  ).trim();
  return result === "yes";
}

export async function resolveBaseTarget(
  sandbox: SandboxHandle,
  baseBranch: string,
): Promise<{ ref: string; source: "remote" | "local" | "head" }> {
  if (await remoteTrackingBranchExists(sandbox, baseBranch)) {
    return { ref: `origin/${baseBranch}`, source: "remote" };
  }
  const branchList = await execSdkGitOperation(
    sandbox,
    `branches`,
    () => sandbox.git.branches(WORKSPACE_DIR),
    10,
  );
  if (branchList.branches.includes(baseBranch)) {
    return { ref: baseBranch, source: "local" };
  }
  return { ref: "HEAD", source: "head" };
}

async function resolveBranchStartTarget(
  sandbox: SandboxHandle,
  branchName: string,
  baseBranch: string,
): Promise<{
  ref: string;
  source: "localBranch" | "remoteBranch" | "base";
}> {
  const branchList = await execSdkGitOperation(
    sandbox,
    `branches`,
    () => sandbox.git.branches(WORKSPACE_DIR),
    10,
  );
  if (branchList.branches.includes(branchName)) {
    return { ref: branchName, source: "localBranch" };
  }
  if (await remoteTrackingBranchExists(sandbox, branchName)) {
    return { ref: `origin/${branchName}`, source: "remoteBranch" };
  }
  const { ref } = await resolveBaseTarget(sandbox, baseBranch);
  return { ref, source: "base" };
}

async function pinBranchUpstream(
  sandbox: SandboxHandle,
  branchName: string,
): Promise<void> {
  if (!isSafeBranchName(branchName)) return;
  const workspaceDir = workspaceDirShell();
  try {
    await execGitCommand(
      sandbox,
      `cd ${workspaceDir} && ${pinBranchUpstreamShell(branchName)}`,
      15,
    );
  } catch (error) {
    logGit(
      `pinBranchUpstream: failed for ${branchName} (continuing): ${errorMessage(error)}`,
    );
  }
}

function pinBranchUpstreamShell(branchName: string): string {
  return `git config ${quote([`branch.${branchName}.remote`])} origin && git config ${quote([`branch.${branchName}.merge`])} ${quote([`refs/heads/${branchName}`])}`;
}

export function isUnresolvedGitIndexError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("needs merge") ||
    lower.includes("resolve your current index first") ||
    lower.includes("unmerged files") ||
    lower.includes("merge_head exists") ||
    lower.includes("not concluded your merge")
  );
}

export async function recoverUnresolvedGitIndex(
  sandbox: SandboxHandle,
): Promise<void> {
  assertEvaCheckout(sandbox);
  const workspaceDir = workspaceDirShell();
  await runLoggedGitStep("recoverUnresolvedGitIndex", WORKSPACE_DIR, () =>
    execGitCommand(
      sandbox,
      [
        `cd ${workspaceDir}`,
        `if [ -f .git/MERGE_HEAD ]; then echo "aborting in-progress merge"; git merge --abort || true; fi`,
        `if [ -d .git/rebase-merge ] || [ -d .git/rebase-apply ]; then echo "aborting in-progress rebase"; git rebase --abort || true; fi`,
        `if [ -f .git/CHERRY_PICK_HEAD ]; then echo "aborting in-progress cherry-pick"; git cherry-pick --abort || true; fi`,
        `if [ -f .git/REVERT_HEAD ]; then echo "aborting in-progress revert"; git revert --abort || true; fi`,
        `if [ -n "$(git ls-files --unmerged)" ]; then echo "resetting unmerged index entries"; git reset --merge || git reset --hard HEAD; fi`,
      ].join(" && "),
      60,
    ),
  );
}

export async function getUserCheckedOutBranch(
  sandbox: SandboxHandle,
  branchName: string,
): Promise<string | null> {
  const workspaceDir = workspaceDirShell();
  const quotedLocalHeadRef = quote([`refs/heads/${branchName}`]);
  const [currentBranch = "", localBranchState = ""] = (
    await execGitCommand(
      sandbox,
      `cd ${workspaceDir} && echo "$(git branch --show-current)|$( (git show-ref --verify --quiet ${quotedLocalHeadRef} && echo exists) || echo missing)"`,
      10,
    )
  )
    .trim()
    .split("|");
  if (
    currentBranch === "" ||
    currentBranch === branchName ||
    localBranchState !== "exists"
  ) {
    return null;
  }
  return currentBranch;
}

export async function hasLocalBranch(
  sandbox: SandboxHandle,
  branchName: string,
): Promise<boolean> {
  const quotedRef = quote([`refs/heads/${branchName}`]);
  const out = await execGitCommand(
    sandbox,
    `cd ${workspaceDirShell()} && ( (git show-ref --verify --quiet ${quotedRef} && echo exists) || echo missing )`,
    10,
  );
  return out.trim() === "exists";
}

export async function checkoutSessionBranch(
  sandbox: SandboxHandle,
  branchName: string,
  baseBranch: string,
): Promise<void> {
  assertEvaCheckout(sandbox);
  const details = `branch=${branchName}, base=${baseBranch}`;
  await runLoggedGitStep("checkoutSessionBranch", details, async () => {
    const quotedBranch = quote([branchName]);
    const quotedRemoteBranch = quote([`origin/${branchName}`]);
    const quotedBase = quote([baseBranch]);
    const pinUpstream = isSafeBranchName(branchName)
      ? `{ ${pinBranchUpstreamShell(branchName)}; } || echo "pinBranchUpstream failed (continuing)" >&2`
      : "true";
    await execGitCommand(
      sandbox,
      [
        `cd ${workspaceDirShell()} || exit 1`,
        `if git show-ref --verify --quiet refs/heads/${quotedBranch}; then`,
        `  if [ "$(git branch --show-current)" != ${quotedBranch} ]; then git checkout ${quotedBranch} || exit 1; fi`,
        "else",
        `  if git rev-parse --verify --quiet refs/remotes/origin/${quotedBase} >/dev/null 2>&1; then start=${quote([`origin/${baseBranch}`])}`,
        `  elif git show-ref --verify --quiet refs/heads/${quotedBase}; then start=${quotedBase}`,
        "  else start=HEAD; fi",
        `  git checkout -f -b ${quotedBranch} ${quotedRemoteBranch} || git checkout -f --no-track -b ${quotedBranch} "$start" || exit 1`,
        "fi",
        pinUpstream,
      ].join("\n"),
      30,
    );
  });
}

export async function checkoutFetchedBaseBranch(
  sandbox: SandboxHandle,
  baseBranch: string,
  timeoutSeconds = 30,
): Promise<void> {
  assertEvaCheckout(sandbox);
  const details = `base=${baseBranch}`;
  await runLoggedGitStep("checkoutFetchedBaseBranch", details, async () => {
    const quotedBranch = quote([baseBranch]);
    const { ref: baseTarget, source } = await resolveBaseTarget(
      sandbox,
      baseBranch,
    );
    const quotedBase = quote([baseTarget]);
    const workspaceDir = workspaceDirShell();
    logGit(`checkoutFetchedBaseBranch: using base source=${source}`);
    if (source === "remote") {
      await execGitCommand(
        sandbox,
        `cd ${workspaceDir} && (git checkout ${quotedBranch} || git checkout -b ${quotedBranch} ${quotedBase}) && git merge --ff-only ${quotedBase}`,
        timeoutSeconds,
      );
      return;
    }
    if (source === "local") {
      await execSdkGitOperation(
        sandbox,
        `checkoutBranch ${baseBranch}`,
        () => sandbox.git.checkoutBranch(WORKSPACE_DIR, baseBranch),
        timeoutSeconds,
      );
      return;
    }
    await execGitCommand(
      sandbox,
      `cd ${workspaceDir} && git checkout -B ${quotedBranch} ${quotedBase}`,
      timeoutSeconds,
    );
  });
}

export async function normalizeSnapshotWorktree(
  sandbox: SandboxHandle,
): Promise<void> {
  assertEvaCheckout(sandbox);
  const workspaceDir = workspaceDirShell();
  await runLoggedGitStep(
    "normalizeSnapshotWorktree",
    WORKSPACE_DIR,
    async () => {
      await execGitCommand(
        sandbox,
        `cd ${workspaceDir} && git reset --hard HEAD && if [ -f /tmp/.startup-commands-done ]; then echo "seeded snapshot marker found; preserving untracked runtime state"; else git clean -fd; fi`,
        60,
      );
    },
  );
}

export function dependencyInstallCommand(pm: string, dir: string): string {
  if (pm === "pnpm") {
    return `npm install -g pnpm && cd ${dir} && pnpm install --config.confirm-modules-purge=false`;
  }
  if (pm === "yarn") {
    return `npm install -g yarn && cd ${dir} && yarn install`;
  }
  return `cd ${dir} && npm install`;
}

/**
 * Prints yes when `dir` has a finished install. Each package manager writes its
 * own state file last, so a `node_modules` folder without one was cut off.
 */
export function dependenciesInstalledCommand(dir: string): string {
  const finished = [
    ".modules.yaml",
    ".package-lock.json",
    ".yarn-integrity",
    ".yarn-state.yml",
  ].map((file) => `[ -e ${quote([`${dir}/node_modules/${file}`])} ]`);
  return `{ ${finished.join(" || ")}; } && echo yes || echo no`;
}

/**
 * pnpm puts its store next to a mounted folder, and refuses an install that was
 * made from another store. So Eva's install and the agent's use this one. pnpm
 * 11 and later read only this name, not `npm_config_store_dir`.
 */
export const OWN_FOLDER_ENV = {
  pnpm_config_store_dir: `${DRIVE_CACHE_ROOT}/pnpm-store`,
  GIT_OPTIONAL_LOCKS: "0",
};

/**
 * Keeps hook installers out of the person's `.git`. husky and simple-git-hooks
 * have a switch; lefthook writes where Git says that the hooks are.
 */
export const NO_HOOK_INSTALL =
  "export CI=1 HUSKY=0 SKIP_INSTALL_SIMPLE_GIT_HOOKS=1 GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/tmp/eva-install-hooks";

/**
 * Global Git settings for a container that has a person's own folder. Git there
 * must not tidy up the repository: it cannot see the person's other worktrees,
 * so it would take them for deleted. The person's SSH addresses, also one with
 * their own host alias, go through Eva's HTTPS access.
 */
export function ownFolderGitConfig(repo: { owner: string; name: string }): string {
  const slug = `${repo.owner}/${repo.name}`.replace(/[.+]/g, "\\$&");
  return [
    "git config --global gc.auto 0",
    "git config --global gc.worktreePruneExpire never",
    "git config --global maintenance.auto false",
    `{ printf '%s\\n' git@github.com: ssh://git@github.com/; git -C ${WORKSPACE_DIR} remote -v | sed -nE ${quote([`s#^[^[:space:]]+[[:space:]]+([^[:space:]]*github[^[:space:]]*[:/])${slug}(\\.git)?/?[[:space:]].*#\\1#Ip`])}; } | sort -u | grep -vxF https://github.com/ | while IFS= read -r from; do git config --global --add url.https://github.com/.insteadOf "$from"; done`,
  ].join(" && ");
}

function frozenInstallCommand(pm: string): string {
  if (pm === "pnpm") {
    return `npm install -g pnpm && pnpm install --frozen-lockfile --store-dir=${OWN_FOLDER_ENV.pnpm_config_store_dir} --config.confirm-modules-purge=false`;
  }
  if (pm === "yarn") {
    return `npm install -g yarn && case "$(yarn --version)" in 1.*) yarn install --frozen-lockfile ;; *) yarn install --immutable ;; esac`;
  }
  return "if [ -f package-lock.json ]; then npm ci; elif [ -f package.json ]; then npm install --no-package-lock; fi";
}

export async function installDependencies(
  sandbox: SandboxHandle,
  pm: string,
  dir: string = WORKSPACE_DIR,
): Promise<void> {
  const timeoutSeconds =
    pm === "pnpm"
      ? PNPM_INSTALL_TIMEOUT_SECONDS
      : pm === "yarn"
        ? YARN_INSTALL_TIMEOUT_SECONDS
        : NPM_INSTALL_TIMEOUT_SECONDS;
  await execHandle(sandbox, dependencyInstallCommand(pm, dir), timeoutSeconds);
}

export async function installPythonDependencies(
  sandbox: SandboxHandle,
  dir: string = WORKSPACE_DIR,
): Promise<void> {
  const result = await installPythonDependenciesBestEffort(sandbox, dir);
  if (!result.attempted) return;
  if (result.ok) {
    logGit("installPythonDependencies: pip install succeeded");
    return;
  }
  logGit(
    "installPythonDependencies: pip install failed (continuing without Python deps)",
  );
}

export async function cloneRepoInto(
  sandbox: SandboxHandle,
  installationId: number,
  owner: string,
  name: string,
  destDir: string,
  onProgress?: (label: string) => Promise<void>,
  gitAccess: SandboxGitAccess = SANDBOX_GIT_WRITE,
): Promise<void> {
  assertEvaCheckout(sandbox, destDir);
  if (onProgress) await onProgress("Cloning repository...");
  const { token: githubToken } = await mintSandboxGitToken(
    installationId,
    gitAccess.kind === "read" ? gitAccess : { kind: "write", repo: { name } },
  );
  const repoUrl = `https://github.com/${owner}/${name}.git`;

  await execHandle(sandbox, `rm -rf ${quote([destDir])}`, 30);

  await retryGitNetworkOperation(
    "cloneRepoInto",
    `${owner}/${name}`,
    () =>
      execSdkGitOperation(
        sandbox,
        `clone ${owner}/${name}`,
        () =>
          sandbox.git.clone(repoUrl, destDir, "x-access-token", githubToken),
        REPO_CLONE_TIMEOUT_SECONDS,
      ),
    { delayStepMs: 2000 },
  );
}

function assertEvaCheckout(sandbox: SandboxHandle, dir: string = WORKSPACE_DIR): void {
  if (isOwnFolderSandbox(sandbox.id) && !dir.startsWith(`${WORKSPACE_ROOT}/`)) {
    throw new Error("Eva does not change Git in your own folder. Ask in the chat to commit, push or switch branch.");
  }
}

async function initEmptyWorkspace(sandbox: SandboxHandle): Promise<void> {
  assertEvaCheckout(sandbox);
  const dir = quote([WORKSPACE_DIR]);
  await execHandle(
    sandbox,
    [
      `rm -rf ${quote([LEGACY_WORKSPACE_DIR])} ${dir}`,
      `mkdir -p ${dir}`,
      `cd ${dir}`,
      "git init -q",
      'git -c user.name=Eva -c user.email=eva@localhost commit -q --allow-empty -m "Empty workspace"',
    ].join(" && "),
    30,
  );
}

async function prepareOwnFolder(
  ctx: ActionCtx,
  sandbox: SandboxHandle,
  installationId: number,
  repo: { owner: string; name: string },
  opts: { install: boolean; onProgress?: (label: string) => Promise<void> },
): Promise<void> {
  await runLoggedGitStep("prepareOwnFolder", `${repo.owner}/${repo.name}`, async () => {
    await execHandle(sandbox, `test -f ${OWN_FOLDER_MARKER}`, 10).catch(() => {
      throw new Error("This computer runs an old version of Eva. Restart its eva container, then try again.");
    });
    await ensureGitCredentialHelper(ctx, sandbox, installationId, repo);
    await execHandle(sandbox, ownFolderGitConfig(repo), 10);
    if (!opts.install) return;
    await opts.onProgress?.("Installing dependencies...");
    try {
      await execHandle(
        sandbox,
        `cd ${WORKSPACE_DIR} && ${NO_HOOK_INSTALL} && ${frozenInstallCommand(await detectPackageManager(sandbox))}`,
        PNPM_INSTALL_TIMEOUT_SECONDS,
      );
    } catch (error) {
      logGit(`prepareOwnFolder: install failed, the agent can repeat it: ${errorMessage(error)}`);
    }
  });
}

export async function cloneAndSetupRepo(
  ctx: ActionCtx,
  sandbox: SandboxHandle,
  installationId: number,
  owner: string,
  name: string,
  shouldInstallDeps: boolean,
  onProgress?: (label: string) => Promise<void>,
  gitAccess: SandboxGitAccess = SANDBOX_GIT_WRITE,
): Promise<void> {
  const details = `${owner}/${name}, installDeps=${shouldInstallDeps}`;
  await runLoggedGitStep("cloneAndSetupRepo", details, async () => {
    await execHandle(sandbox, `rm -rf ${quote([LEGACY_WORKSPACE_DIR])}`, 30);
    await cloneRepoInto(
      sandbox,
      installationId,
      owner,
      name,
      WORKSPACE_DIR,
      onProgress,
      gitAccess,
    );

    await ensureGitCredentialHelper(ctx, sandbox, installationId, {
      owner,
      name,
    });

    if (!shouldInstallDeps) {
      return;
    }
    if (onProgress) await onProgress("Installing dependencies...");
    const pm = await detectPackageManager(sandbox);
    logGit(
      `installDependencies: detected package manager "${pm}" for ${owner}/${name}`,
    );
    await installDependencies(sandbox, pm);
    await installPythonDependencies(sandbox);
  });
}

export async function setupBranch(
  sandbox: SandboxHandle,
  branchName: string,
  baseBranch: string,
): Promise<void> {
  assertEvaCheckout(sandbox);
  const details = `branch=${branchName}, base=${baseBranch}`;
  await runLoggedGitStep("setupBranch", details, async () => {
    const { ref: startTarget, source } = await resolveBranchStartTarget(
      sandbox,
      branchName,
      baseBranch,
    );
    logGit(
      `setupBranch: using start source=${source} ref=${startTarget} for branch=${branchName}`,
    );
    const quotedBranch = quote([branchName]);
    const quotedStartTarget = quote([startTarget]);
    const workspaceDir = workspaceDirShell();
    await execGitCommand(
      sandbox,
      `cd ${workspaceDir} && git checkout --no-track -B ${quotedBranch} ${quotedStartTarget}`,
      15,
    );
    await pinBranchUpstream(sandbox, branchName);
  });
}

type BranchPublishSync = {
  remoteExists: boolean;
  replaceRemoteTip?: string;
};

async function localBranchReflogShas(
  sandbox: SandboxHandle,
  branchName: string,
  workspaceDirOverride?: string,
): Promise<string[]> {
  const workspaceDir = workspaceDirOverride ?? workspaceDirShell();
  const quotedLocalRef = quote([`refs/heads/${branchName}`]);
  try {
    return parseGitNameOnlyList(
      await execGitCommand(
        sandbox,
        `cd ${workspaceDir} && git reflog show --format=%H ${quotedLocalRef}`,
        15,
      ),
    );
  } catch (error) {
    logGit(
      `localBranchReflogShas: no reflog for ${branchName}: ${errorMessage(error)}`,
    );
    return [];
  }
}

async function readCheckoutFacts(
  sandbox: SandboxHandle,
  chatBranch: string,
  workspaceDir: string,
): Promise<CheckoutFacts> {
  const localRef = quote([`refs/heads/${chatBranch}`]);
  const pinKey = quote([AUTO_PUBLISH_BRANCH_GIT_CONFIG]);
  const [currentBranch = "", exists = "", pinned = "", stray = ""] = (
    await execGitCommand(
      sandbox,
      `cd ${workspaceDir} && b="$(git branch --show-current)" && echo "$b|$(git show-ref --verify --quiet ${localRef} && echo 1 || echo 0)|$(git config --get ${pinKey} || true)|$(if [ -z "$b" ]; then git rev-list --count HEAD --not --branches --remotes; else echo 0; fi)"`,
      15,
    )
  )
    .trim()
    .split("|");
  return {
    currentBranch,
    chatBranch,
    chatBranchExists: exists === "1",
    pinned: pinned === chatBranch,
    strayCommits: Number(stray) || 0,
  };
}

async function settleCheckoutForPublish(
  sandbox: SandboxHandle,
  chatBranch: string,
  workspaceDir: string,
): Promise<Extract<PublishPlan, { action: "publish" | "skip" }>> {
  for (let step = 0; step < 2; step += 1) {
    const plan = planBranchPublish(
      await readCheckoutFacts(sandbox, chatBranch, workspaceDir),
    );
    switch (plan.action) {
      case "publish":
      case "skip":
        return plan;
      case "refuse":
        throw new Error(`Refusing to publish ${chatBranch}: ${plan.reason}`);
      case "switch-to-chat":
        logGit(
          `settleCheckoutForPublish: sandbox on a detached HEAD; switching back to ${chatBranch}`,
        );
        try {
          await execGitCommand(
            sandbox,
            `cd ${workspaceDir} && git switch ${quote([chatBranch])}`,
            15,
          );
        } catch (error) {
          throw new Error(
            `Refusing to publish ${chatBranch}: sandbox is on a detached HEAD and \`git switch ${chatBranch}\` failed, likely because uncommitted changes conflict with it: ${errorMessage(error)}`,
            { cause: error },
          );
        }
        break;
      case "create-chat":
        logGit(
          `settleCheckoutForPublish: sandbox stranded with no local ${chatBranch}; creating it at HEAD`,
        );
        await execGitCommand(
          sandbox,
          `cd ${workspaceDir} && git switch -c ${quote([chatBranch])}`,
          15,
        );
        await pinBranchUpstream(sandbox, chatBranch);
        break;
    }
  }
  throw new Error(
    `Refusing to publish ${chatBranch}: the checkout did not settle on a branch`,
  );
}

async function synchronizeBranchForPublish(
  sandbox: SandboxHandle,
  owner: string,
  name: string,
  branchName: string,
  workspaceDirOverride?: string,
): Promise<BranchPublishSync> {
  if (!isSafeBranchName(branchName)) {
    throw new Error(`Unsafe branch name: ${branchName}`);
  }

  const workspaceDir = workspaceDirOverride ?? workspaceDirShell();

  const fetched = await fetchBranchRefs(sandbox, owner, name, [branchName], {
    prune: false,
    timeoutSeconds: 60,
    retryAttempts: 2,
    workspaceDir,
  });
  const remoteRefName = `refs/remotes/origin/${branchName}`;
  const quotedRemoteRef = quote([remoteRefName]);
  const quotedLocalRef = quote([`refs/heads/${branchName}`]);
  if (!fetched.includes(branchName)) {
    await execGitCommand(
      sandbox,
      `cd ${workspaceDir} && git update-ref -d ${quotedRemoteRef}`,
      10,
    );
    return { remoteExists: false };
  }

  const divergence = (
    await execGitCommand(
      sandbox,
      `cd ${workspaceDir} && git rev-list --left-right --count ${quotedRemoteRef}...${quotedLocalRef}`,
      15,
    )
  ).trim();
  if (/^0\s+\d+$/.test(divergence)) {
    return { remoteExists: true };
  }
  if (/^[1-9]\d*\s+0$/.test(divergence)) {
    await execGitCommand(
      sandbox,
      `cd ${workspaceDir} && git merge --ff-only ${quotedRemoteRef}`,
      30,
    );
    return { remoteExists: true };
  }
  if (/^[1-9]\d*\s+[1-9]\d*$/.test(divergence)) {
    const [remoteOnlyCommits, localOnlyCommits] = divergence.split(/\s+/);
    const remoteTip = (
      await execGitCommand(
        sandbox,
        `cd ${workspaceDir} && git rev-parse --verify ${quotedRemoteRef}`,
        10,
      )
    ).trim();
    const reflogShas = await localBranchReflogShas(
      sandbox,
      branchName,
      workspaceDir,
    );
    if (rewrittenBranchIsOwnHistory(remoteTip, reflogShas)) {
      if (!isEvaOwnedBranch(branchName)) {
        throw new Error(rewrittenBranchPublishError(branchName));
      }
      logGit(
        `synchronizeBranchForPublish: origin/${branchName} tip ${remoteTip.slice(0, 7)} is in the local branch reflog (${reflogShas.length} entries); the local branch rewrote its own history — publishing leased on that tip (${remoteOnlyCommits} remote-only commits vs ${localOnlyCommits} local)`,
      );
      return { remoteExists: true, replaceRemoteTip: remoteTip };
    }
    logGit(
      `synchronizeBranchForPublish: origin/${branchName} tip ${remoteTip.slice(0, 7)} is not in the local branch reflog (${reflogShas.length} entries); merging its ${remoteOnlyCommits} remote-only commits into the ${localOnlyCommits} local`,
    );
    try {
      await execGitCommand(
        sandbox,
        `cd ${workspaceDir} && git merge --no-edit ${quotedRemoteRef}`,
        120,
      );
    } catch (error) {
      logGit(
        `synchronizeBranchForPublish: merge origin/${branchName} failed: ${errorMessage(error)}`,
      );
      try {
        await execGitCommand(
          sandbox,
          `cd ${workspaceDir} && git merge --abort`,
          30,
        );
      } catch (abortError) {
        logGit(
          `synchronizeBranchForPublish: merge --abort failed: ${errorMessage(abortError)}`,
        );
      }
      throw new Error(
        `Could not merge origin/${branchName} (${remoteOnlyCommits} commits this sandbox never had) into the local branch (${localOnlyCommits} unpublished commits). The sandbox was left clean — there are no conflict markers to resolve. If you rewrote history, force-push; if both sides committed, merge the remote branch in the sandbox and retry.`,
      );
    }
    return { remoteExists: true };
  }
  throw new Error(
    `Could not classify branch divergence for ${branchName}: ${divergence}`,
  );
}

export async function pushBranchToOrigin(
  sandbox: SandboxHandle,
  owner: string,
  name: string,
  branchName: string,
  opts?: {
    timeoutSeconds?: number;
    retryAttempts?: number;
    workspaceDir?: string;
  },
): Promise<{ pushed: boolean; published: boolean }> {
  assertEvaCheckout(sandbox, opts?.workspaceDir);
  const details = `${owner}/${name}, branch=${branchName}`;
  return await runLoggedGitStep("pushBranchToOrigin", details, async () => {
    const workspaceDir = opts?.workspaceDir ?? workspaceDirShell();
    const plan = await settleCheckoutForPublish(
      sandbox,
      branchName,
      workspaceDir,
    );
    if (plan.action === "skip") {
      logGit(`pushBranchToOrigin: ${plan.reason} (${details})`);
      return { pushed: false, published: false };
    }
    if (plan.branch !== branchName) {
      logGit(
        `pushBranchToOrigin: sandbox is on side branch ${plan.branch}; publishing it instead (${details})`,
      );
    }
    const result = await publishCheckedOutBranch(
      sandbox,
      owner,
      name,
      plan.branch,
      { ...opts, workspaceDir },
    );
    return plan.branch === branchName
      ? result
      : { pushed: false, published: false };
  });
}

export type BranchPublishPolicy =
  | { mode: "publish"; chatBranch: string; pinned: boolean }
  | { mode: "readOnly"; chatBranch: string };

export async function writeBranchPublishPolicy(
  sandbox: SandboxHandle,
  policy: BranchPublishPolicy,
): Promise<void> {
  assertEvaCheckout(sandbox);
  const branch = quote([policy.chatBranch]);
  const pinKey = quote([AUTO_PUBLISH_BRANCH_GIT_CONFIG]);
  const readOnlyKey = quote([READ_ONLY_CHECKOUT_GIT_CONFIG]);
  const unset = (key: string) => `(git config --unset ${key} || true)`;
  const modeKeys =
    policy.mode === "readOnly"
      ? `git config ${readOnlyKey} true && ${unset(pinKey)}`
      : `${unset(readOnlyKey)} && ${policy.pinned ? `git config ${pinKey} ${branch}` : unset(pinKey)}`;
  await execGitCommand(
    sandbox,
    `cd ${workspaceDirShell()} && git config ${quote([CHAT_BRANCH_GIT_CONFIG])} ${branch} && ${modeKeys}`,
    10,
  );
}

export async function commitWorkingTree(
  sandbox: SandboxHandle,
  workspaceDir: string,
  message: string,
): Promise<void> {
  assertEvaCheckout(sandbox, workspaceDir);
  const pathspecs = quote(["--", ".", ...COMMIT_EXCLUDE_PATHSPECS]);
  await execGitCommand(
    sandbox,
    `cd ${workspaceDir} && git add -A ${pathspecs} && (git diff --cached --quiet || git commit -q -m ${quote([message])})`,
    30,
  );
}

export async function commitAndPushCheckedOutBranch(
  sandbox: SandboxHandle,
  owner: string,
  name: string,
): Promise<{
  branch: string;
  sync: { uncommittedFiles: number; unpushedCommits: number };
}> {
  const workspaceDir = workspaceDirShell();
  const branch = (
    await execGitCommand(sandbox, `cd ${workspaceDir} && git branch --show-current`, 10)
  ).trim();
  if (!isEvaOwnedBranch(branch)) {
    throw new Error(
      branch === ""
        ? "The sandbox is on a detached HEAD. Check out a branch first."
        : `Eva only pushes eva/ branches. The sandbox is on ${branch}.`,
    );
  }
  await commitWorkingTree(sandbox, workspaceDir, "task: commit work from the sandbox");
  await pushBranchToOrigin(sandbox, owner, name, branch, {
    timeoutSeconds: 90,
    retryAttempts: 3,
  });
  const pathspecs = quote(["--", ".", ...COMMIT_EXCLUDE_PATHSPECS]);
  const [uncommitted = "", unpushed = ""] = (
    await execGitCommand(
      sandbox,
      `cd ${workspaceDir} && echo "$(git status --porcelain ${pathspecs} | wc -l)|$(git rev-list --count HEAD --not --remotes=origin)"`,
      15,
    )
  )
    .trim()
    .split("|");
  return {
    branch,
    sync: {
      uncommittedFiles: Number(uncommitted) || 0,
      unpushedCommits: Number(unpushed) || 0,
    },
  };
}

async function publishCheckedOutBranch(
  sandbox: SandboxHandle,
  owner: string,
  name: string,
  branchName: string,
  opts: {
    timeoutSeconds?: number;
    retryAttempts?: number;
    workspaceDir: string;
  },
): Promise<{ pushed: boolean; published: boolean }> {
  const details = `${owner}/${name}, branch=${branchName}`;
  const workspaceDir = opts.workspaceDir;
  const quotedRefspec = quote([
    `refs/heads/${branchName}:refs/heads/${branchName}`,
  ]);
  const repoUrl = bareGitHubRepoUrl(owner, name);
  const maxAttempts = opts.retryAttempts ?? 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const { remoteExists, replaceRemoteTip } =
      await synchronizeBranchForPublish(
        sandbox,
        owner,
        name,
        branchName,
        workspaceDir,
      );
    const lease =
      replaceRemoteTip === undefined
        ? ""
        : `--force-with-lease=${quote([`refs/heads/${branchName}:${replaceRemoteTip}`])} `;

    let unpushedCount: string | undefined;
    try {
      const exclusion = remoteExists
        ? quote([`refs/remotes/origin/${branchName}`])
        : "--remotes=origin";
      unpushedCount = (
        await execGitCommand(
          sandbox,
          `cd ${workspaceDir} && git rev-list --count HEAD --not ${exclusion}`,
          15,
        )
      ).trim();
    } catch (error) {
      logGit(
        `pushBranchToOrigin: ahead-of-remote gate failed, pushing anyway (${details}): ${errorMessage(error)}`,
      );
    }
    if (unpushedCount === "0") {
      logGit(
        `pushBranchToOrigin: skipped — HEAD has no commits origin lacks (${details})`,
      );
      return { pushed: false, published: remoteExists };
    }

    try {
      await execGitCommand(
        sandbox,
        `${gitRemoteAuthPrefix(workspaceDir, repoUrl)} git push ${lease}-u origin ${quotedRefspec}`,
        opts.timeoutSeconds ?? 60,
      );
      return { pushed: true, published: true };
    } catch (error) {
      const message = errorMessage(error);
      const shouldRetry =
        attempt < maxAttempts &&
        (isRetryableGitNetworkError(message) ||
          isNonFastForwardPushError(message));
      if (!shouldRetry) {
        throw error;
      }
      const delayMs = 1000 * attempt;
      logGit(
        `pushBranchToOrigin: remote moved or push was transient; refetching in ${delayMs}ms after attempt ${attempt}/${maxAttempts} (${details}): ${message}`,
      );
      await sleep(delayMs);
    }
  }
  throw new Error(`pushBranchToOrigin exhausted retries (${details})`);
}

export async function forcePushBranchToOrigin(
  sandbox: SandboxHandle,
  owner: string,
  name: string,
  branchName: string,
  opts?: {
    workspaceDir?: string;
  },
): Promise<void> {
  assertEvaCheckout(sandbox, opts?.workspaceDir);
  if (!isSafeBranchName(branchName)) {
    throw new Error(`Unsafe branch name: ${branchName}`);
  }
  const details = `${owner}/${name}, branch=${branchName}`;
  await runLoggedGitStep("forcePushBranchToOrigin", details, async () => {
    const workspaceDir = opts?.workspaceDir ?? workspaceDirShell();
    const quotedLocalRef = quote([`refs/heads/${branchName}`]);
    const localBranchState = (
      await execGitCommand(
        sandbox,
        `cd ${workspaceDir} && ((git show-ref --verify --quiet ${quotedLocalRef} && echo exists) || echo missing)`,
        10,
      )
    ).trim();
    if (localBranchState !== "exists") {
      throw new Error(
        `Cannot force-push ${branchName}: the branch does not exist in the sandbox`,
      );
    }
    const fetched = await fetchBranchRefs(sandbox, owner, name, [branchName], {
      prune: false,
      timeoutSeconds: 60,
      retryAttempts: 2,
      workspaceDir,
    });
    const lease = fetched.includes(branchName)
      ? `--force-with-lease=${quote([`refs/heads/${branchName}`])} `
      : "";
    const quotedRefspec = quote([
      `refs/heads/${branchName}:refs/heads/${branchName}`,
    ]);
    const repoUrl = bareGitHubRepoUrl(owner, name);
    await execGitCommand(
      sandbox,
      `${gitRemoteAuthPrefix(workspaceDir, repoUrl)} git push ${lease}-u origin ${quotedRefspec}`,
      90,
    );
  });
}

function isSnapshotUnusableError(err: unknown): boolean {
  if (err instanceof SandboxSnapshotMissingError) return true;
  const msg = errorMessage(err);
  const requestedASnapshot =
    msg.includes("vercel create failed (snapshot=") &&
    !msg.includes("vercel create failed (snapshot=none");
  if (!requestedASnapshot) return false;

  const lower = msg.toLowerCase();
  return (
    lower.includes("not_found") ||
    lower.includes("not found") ||
    lower.includes("does not exist") ||
    lower.includes("snapshot_not_found") ||
    lower.includes("invalid_snapshot")
  );
}

type PreparedSandbox = {
  sandbox: SandboxHandle;
  usedSnapshot: boolean;
  dockerReady: Promise<boolean>;
};

export async function createSandboxAndPrepareRepo(
  ctx: ActionCtx,
  client: SandboxClient,
  installationId: number,
  owner: string,
  name: string,
  sandboxEnvVars: Record<string, string>,
  lifecycle: SandboxLifecycle,
  snapshotName?: string,
  onSandboxAcquired?: (sandbox: SandboxHandle) => Promise<void>,
  onProgress?: (label: string) => Promise<void>,
  syncStrategy: RepoSyncStrategy = { mode: "all" },
  readyTimeoutSeconds?: number,
  skipInstallDeps = false,
  forkFrom?: string,
  driveCacheRole: DriveCacheRole = DRIVE_CACHE_READER,
  deferDocker = false,
  profile?: SessionSandboxProfile,
  gitAccess: SandboxGitAccess = SANDBOX_GIT_WRITE,
): Promise<PreparedSandbox> {
  let sandbox: SandboxHandle | undefined;
  try {
    const scopedAccess: SandboxGitAccess =
      gitAccess.kind === "write" ? { kind: "write", repo: { name } } : gitAccess;
    const details = `${owner}/${name}, forkFrom=${forkFrom ?? "none"}, snapshot=${snapshotName ?? "none"}, syncStrategy=${syncStrategy.mode}`;
    const ownFolder = profile?.ownFolder;
    return await runLoggedGitStep(
      "createSandboxAndPrepareRepo",
      details,
      async () => {
        if (onProgress) await onProgress("Creating sandbox...");
        let effectiveSnapshot = snapshotName;
        try {
          sandbox = await createSandbox(
            client,
            scopedAccess,
            installationId,
            sandboxEnvVars,
            lifecycle,
            effectiveSnapshot,
            readyTimeoutSeconds,
            onSandboxAcquired,
            forkFrom,
            driveCacheRole,
            profile,
          );
        } catch (err) {
          if (!forkFrom && effectiveSnapshot && isSnapshotUnusableError(err)) {
            logGit(
              `createSandboxAndPrepareRepo: snapshot ${effectiveSnapshot} is in error state — falling back to default snapshot + git clone (${errorMessage(err)})`,
            );
            if (onProgress)
              await onProgress("Snapshot unavailable — cloning instead...");
            effectiveSnapshot = undefined;
            sandbox = await createSandbox(
              client,
              scopedAccess,
              installationId,
              sandboxEnvVars,
              lifecycle,
              undefined,
              readyTimeoutSeconds,
              onSandboxAcquired,
              undefined,
              driveCacheRole,
              profile,
            );
          } else {
            throw err;
          }
        }
        const createdSandbox = sandbox;
        const dockerReady = runLoggedGitStep(
          "createSandbox.bootstrapDocker",
          createdSandbox.id,
          () => bootstrapVercelDocker(createdSandbox),
        );
        if (!deferDocker) await dockerReady;
        if (gitAccess.kind === "none") {
          await initEmptyWorkspace(sandbox);
          return { sandbox, usedSnapshot: false, dockerReady };
        }
        if (ownFolder) {
          await prepareOwnFolder(
            ctx,
            sandbox,
            installationId,
            { owner, name },
            { install: !skipInstallDeps, onProgress },
          );
          return { sandbox, usedSnapshot: false, dockerReady };
        }
        if (effectiveSnapshot || forkFrom) {
          await Promise.all([
            normalizeSnapshotWorktree(sandbox),
            ensureGitCredentialHelper(ctx, sandbox, installationId, {
              owner,
              name,
            }),
          ]);
          if (syncStrategy.mode !== "none") {
            if (onProgress) await onProgress("Syncing repository...");
            await syncRepo(sandbox, owner, name, syncStrategy);
          }
          return { sandbox, usedSnapshot: true, dockerReady };
        }
        if (lifecycle.ephemeral && syncStrategy.mode === "none") {
          await cloneAndSetupRepo(
            ctx,
            sandbox,
            installationId,
            owner,
            name,
            false,
            onProgress,
            gitAccess,
          );
          return { sandbox, usedSnapshot: false, dockerReady };
        }
        await cloneAndSetupRepo(
          ctx,
          sandbox,
          installationId,
          owner,
          name,
          !lifecycle.ephemeral && !skipInstallDeps,
          onProgress,
          gitAccess,
        );
        if (syncStrategy.mode !== "none") {
          if (onProgress) await onProgress("Syncing repository...");
          await syncRepo(sandbox, owner, name, syncStrategy);
        }
        return { sandbox, usedSnapshot: false, dockerReady };
      },
    );
  } catch (error) {
    if (sandbox) {
      await deleteSandboxAndCredentials(ctx, sandbox);
    }
    throw error;
  }
}

export async function getOrCreateSandbox(
  ctx: ActionCtx,
  client: SandboxClient,
  existingSandboxId: string | undefined,
  installationId: number,
  owner: string,
  name: string,
  sandboxEnvVars: Record<string, string>,
  lifecycle: SandboxLifecycle,
  snapshotName?: string,
  onProgress?: (label: string) => Promise<void>,
  syncStrategy: RepoSyncStrategy = { mode: "all" },
): Promise<{
  sandbox: SandboxHandle;
  isNew: boolean;
  resumeFellBack: boolean;
}> {
  const details = `${owner}/${name}, existingSandboxId=${existingSandboxId ?? "none"}, snapshot=${snapshotName ?? "none"}, syncStrategy=${syncStrategy.mode}`;
  return await runLoggedGitStep("getOrCreateSandbox", details, async () => {
    if (existingSandboxId) {
      const resumed = await tryResumeSandbox(
        ctx,
        client,
        existingSandboxId,
        installationId,
        owner,
        name,
        sandboxEnvVars,
        syncStrategy,
        onProgress,
      );
      if (resumed) {
        return { sandbox: resumed, isNew: false, resumeFellBack: false };
      }
      if (onProgress) {
        await onProgress("Previous sandbox expired — creating a fresh one...");
      }
    }
    const { sandbox } = await createSandboxAndPrepareRepo(
      ctx,
      client,
      installationId,
      owner,
      name,
      sandboxEnvVars,
      lifecycle,
      snapshotName,
      undefined,
      onProgress,
      syncStrategy,
    );
    return {
      sandbox,
      isNew: true,
      resumeFellBack: existingSandboxId !== undefined,
    };
  });
}

function isSandboxMissingError(err: unknown): boolean {
  return isSandboxGoneError(err);
}

async function tryResumeSandbox(
  ctx: ActionCtx,
  client: SandboxClient,
  existingSandboxId: string,
  installationId: number,
  owner: string,
  name: string,
  sandboxEnvVars: Record<string, string>,
  syncStrategy: RepoSyncStrategy,
  onProgress?: (label: string) => Promise<void>,
): Promise<SandboxHandle | null> {
  const maxAttempts = 4;
  const backoffMs = [2000, 4000, 8000];
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      if (onProgress) await onProgress("Resuming sandbox...");
      const sandbox = await client.get(existingSandboxId);
      try {
        await sandbox.refresh();
      } catch (refreshErr) {
        if (isSandboxMissingError(refreshErr)) {
          logGit(
            `getOrCreateSandbox: resume refresh says gone — will create new one (${errorMessage(refreshErr)})`,
          );
          return null;
        }
        throw refreshErr;
      }
      if (sandbox.state === "gone" || sandbox.state === "error") {
        logGit(
          `getOrCreateSandbox: resume state=${sandbox.state} — will create new one`,
        );
        return null;
      }
      await ensureSandboxRunning(sandbox, {
        timeoutSeconds: RESUME_READY_TIMEOUT_SECONDS,
        resumeAfterStop: true,
        onRestoring: onProgress
          ? () => onProgress("Resuming sandbox...")
          : undefined,
      });
      if (!(await sandboxHoldsRepo(ctx, sandbox.id))) {
        await installRuntimeEnv(
          sandbox,
          installationId,
          aveSandboxEnv(sandboxEnvVars),
        );
        return sandbox;
      }
      await installRuntimeEnv(sandbox, installationId, sandboxEnvVars);
      await ensureGitCredentialHelper(ctx, sandbox, installationId, {
        owner,
        name,
      });
      if (syncStrategy.mode !== "none") {
        if (onProgress) await onProgress("Syncing repository...");
        await syncRepo(sandbox, owner, name, syncStrategy);
      }
      return sandbox;
    } catch (err) {
      if (isSandboxMissingError(err)) {
        logGit(
          `getOrCreateSandbox: resume failed because sandbox is gone — will create new one (${errorMessage(err)})`,
        );
        return null;
      }
      if (attempt === maxAttempts) throw err;
      const delay = backoffMs[attempt - 1] ?? 8000;
      logGit(
        `getOrCreateSandbox: resume attempt ${attempt}/${maxAttempts} failed, retrying in ${delay}ms — ${errorMessage(err)}`,
      );
      await sleep(delay);
    }
  }
  return null;
}
