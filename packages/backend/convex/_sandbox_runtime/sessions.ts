"use node";

import { aveSandboxEnv } from "../_ave/sandboxEnv";
import { measureServer } from "../_measure";
import { v } from "convex/values";
import { formatDurationMsShort } from "@eva/shared/duration";
import { internalAction } from "../_generated/server";
import { internal } from "../_generated/api";
import type { DataModel, Id, Doc } from "../_generated/dataModel";
import {
  execHandle,
  getSandboxHandle,
  resolveSandboxContext,
  resolveSandboxClientOnly,
  ensureSandboxRunning,
  ensureDockerDaemon,
  RESUME_READY_TIMEOUT_SECONDS,
  errorMessage,
  workspaceDirShell,
  WORKSPACE_DIR,
} from "./helpers";
import {
  restoreRuntimeCredentials,
  checkoutSessionBranch,
  getUserCheckedOutBranch,
  hasLocalBranch,
  createSandboxAndPrepareRepo,
  fetchBranchRefs,
  forcePushBranchToOrigin,
  isRetryableSessionStepError,
  isUnresolvedGitIndexError,
  recoverUnresolvedGitIndex,
  retryGitNetworkOperation,
  dependencyInstallCommand,
  SESSION_LIFECYCLE,
} from "./git";
import { SandboxGoneError, isSandboxGoneError } from "./sandboxErrors";
import { deleteSandboxAndCredentials } from "./gitCredentials";
import { ensureSwapFile } from "./swap";
import type { SandboxClient, SandboxHandle } from "../_sandbox/provider";
import { isOwnFolderSandbox } from "../_sandbox/sandboxRef";
import { sandboxOwnerKey, sandboxStartupEntityId } from "@eva/shared";
import type { ProgressStep } from "./startupProgress";
import { isSupersededStart } from "../_sandbox/transitions";
import {
  detectPackageManager,
  installPythonDependenciesBestEffort,
  startSessionServices,
} from "./devServer";
import {
  launchDevServerInConsole,
  launchLinkedRepoDevServerInConsole,
} from "../_pty/launchDevServerInConsole";
import {
  prewarmSessionChatDaemon,
  runStartupCommandsDirect,
  type StartupRerun,
} from "./execution";
import { resolveVercelConsoleDevCommand } from "./vercelAppPorts";
import type { GenericActionCtx } from "convex/server";
import { startDesktopWithChrome } from "./desktop";
import { sleep } from "../_shared/async";
import { SANDBOX_GIT_WRITE } from "../githubAuth";
import {
  isReadOnlySandboxOwner,
  sessionOwner,
  sessionSandboxProfile,
} from "../_sessions/owner";

export async function launchPreviewDevServer(
  handle: SandboxHandle,
  ownerKey: string,
  devCommand: string,
  devPort: number,
  rootDir: string,
  dir: string = WORKSPACE_DIR,
): Promise<void> {
  const resolved = await resolveVercelConsoleDevCommand(
    handle,
    rootDir,
    devPort,
    devCommand,
  );
  await launchDevServerInConsole(
    handle,
    ownerKey,
    resolved.devCommand,
    resolved.listenPort,
    dir,
  );
}

export async function startServicesWithRestoreAlert(
  ctx: GenericActionCtx<DataModel>,
  parentId: Id<"sessions">,
  handle: SandboxHandle,
  rootDir: string,
  repo: Doc<"githubRepos"> | null,
): Promise<{ port: number; devCommand: string }> {
  const services = await startSessionServices(
    handle,
    rootDir,
    devOverrides(repo),
  );
  if (services.restoreError !== undefined) {
    await ctx.runMutation(internal._chat.seededRestoreAlert.insert, {
      parentId,
      error: services.restoreError,
    });
  }
  return { port: services.port, devCommand: services.devCommand };
}

function devOverrides(
  repo: Doc<"githubRepos"> | null,
): { devPort?: number; devCommand?: string } | undefined {
  if (!repo) return undefined;
  if (repo.devPort === undefined && repo.devCommand === undefined)
    return undefined;
  return { devPort: repo.devPort, devCommand: repo.devCommand };
}

function logSession(message: string): void {
  console.log(`[sandbox][sessions] ${message}`);
}

function replaceMaybeReadOnlyMessage(error: Error, message: string): void {
  Object.defineProperty(error, "message", {
    value: message,
    configurable: true,
    writable: true,
  });
}

async function runLoggedSessionStep<T>(
  label: string,
  details: string,
  fn: () => Promise<T>,
): Promise<T> {
  const startedAt = Date.now();
  logSession(`${label} started${details ? ` (${details})` : ""}`);
  try {
    const result = await fn();
    logSession(
      `${label} completed in ${formatDurationMsShort(Date.now() - startedAt)}${details ? ` (${details})` : ""}`,
    );
    return result;
  } catch (error) {
    console.error(
      `[sandbox][sessions] ${label} failed after ${formatDurationMsShort(Date.now() - startedAt)}${details ? ` (${details})` : ""}: ${error instanceof Error ? error.message : String(error)}`,
    );
    if (
      error instanceof Error &&
      !(error instanceof SandboxStartAbortedError)
    ) {
      const anonymousDetail = `failed with no error message (constructor=${error.constructor.name}, stack: ${(error.stack ?? "none").split("\n").slice(0, 4).join(" | ").slice(0, 400)})`;
      replaceMaybeReadOnlyMessage(
        error,
        `${label}: ${errorMessage(error, anonymousDetail)}`,
      );
    }
    throw error;
  }
}

function describeCommandRun(
  kind: "background" | "startup",
  result: { ran: boolean; commandCount: number; errors: string[] },
): string | null {
  if (!result.ran || result.commandCount === 0) return null;
  const verb = kind === "background" ? "Launched" : "Ran";
  const errors =
    result.errors.length > 0 ? ` with errors: ${result.errors.join("; ")}` : "";
  return `${verb} ${result.commandCount} ${kind} command(s)${errors}`;
}

async function runBackgroundCommandsStep(
  ctx: GenericActionCtx<DataModel>,
  step: string,
  sandboxDetails: string,
  args: {
    sandboxId: string;
    repoId: Id<"githubRepos">;
    sessionId?: Id<"sessions">;
  },
): Promise<boolean> {
  return await runLoggedSessionStep(step, sandboxDetails, async () => {
    const result = await ctx.runAction(
      internal.sandbox.runBackgroundCommands,
      args,
    );
    const line = describeCommandRun("background", result);
    if (line) logSession(line);
    return result.ran;
  });
}

async function runStartupCommandsStep(
  ctx: GenericActionCtx<DataModel>,
  step: string,
  sandboxDetails: string,
  args: { sandboxId: string; repoId: Id<"githubRepos">; rerun?: StartupRerun },
): Promise<string[]> {
  return await runLoggedSessionStep(step, sandboxDetails, async () => {
    const result = await runStartupCommandsDirect(ctx, args);
    const line = describeCommandRun("startup", result);
    if (line) logSession(line);
    return result.errors;
  });
}

async function checkoutSessionBranchWithRetry(
  sandbox: SandboxHandle,
  branchName: string,
  baseBranch: string,
): Promise<void> {
  const maxAttempts = 3;
  let recoveredUnresolvedIndex = false;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await checkoutSessionBranch(sandbox, branchName, baseBranch);
      if (attempt > 1) {
        logSession(
          `checkoutSessionBranchWithRetry recovered on retry ${attempt}/${maxAttempts} (branch=${branchName}, base=${baseBranch})`,
        );
      }
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (
        attempt < maxAttempts &&
        !recoveredUnresolvedIndex &&
        isUnresolvedGitIndexError(message)
      ) {
        recoveredUnresolvedIndex = true;
        logSession(
          `checkoutSessionBranchWithRetry recovering unresolved git index (attempt ${attempt}/${maxAttempts}, branch=${branchName}, base=${baseBranch}): ${message}`,
        );
        try {
          await recoverUnresolvedGitIndex(sandbox);
        } catch (recoverError) {
          logSession(
            `checkoutSessionBranchWithRetry unresolved-index recovery failed (branch=${branchName}, base=${baseBranch}): ${errorMessage(recoverError, "recovery failed")}`,
          );
        }
        continue;
      }
      const canRetry =
        attempt < maxAttempts && isRetryableSessionStepError(message);
      if (!canRetry) {
        throw error;
      }
      const delayMs = 1000 * attempt;
      logSession(
        `checkoutSessionBranchWithRetry retrying after ${delayMs}ms (attempt ${attempt}/${maxAttempts}, branch=${branchName}, base=${baseBranch}): ${message}`,
      );
      await sleep(delayMs);
    }
  }
}

class SandboxStartAbortedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SandboxStartAbortedError";
  }
}

async function sessionStopRequested(
  ctx: GenericActionCtx<DataModel>,
  sessionId: Id<"sessions">,
  startAttempt?: number,
): Promise<boolean> {
  const session = await ctx.runQuery(internal.sessions.getInternal, {
    id: sessionId,
  });
  return (
    !session ||
    session.status === "stopping" ||
    session.status === "closed" ||
    isSupersededStart(session.sandboxStartAttempt, startAttempt)
  );
}

async function abortReuseIfSessionStopped(
  ctx: GenericActionCtx<DataModel>,
  sessionId: Id<"sessions">,
  sandboxId: string,
  startAttempt?: number,
): Promise<void> {
  if (await sessionStopRequested(ctx, sessionId, startAttempt)) {
    throw new SandboxStartAbortedError(
      `reuse aborted: stop requested or start superseded for sandbox ${sandboxId}`,
    );
  }
}

async function resumeReusedSandbox(
  ctx: GenericActionCtx<DataModel>,
  handle: SandboxHandle,
  opts: {
    repoOwner: string;
    repoName: string;
    branchName: string;
    baseBranch: string;
    onRestoring: () => Promise<void>;
    repoId: Id<"githubRepos">;
    onEarlyReady: () => Promise<void>;
    shouldAbort?: () => Promise<boolean>;
  },
): Promise<void> {
  const abortIfStopRequested = async (): Promise<void> => {
    if (opts.shouldAbort && (await opts.shouldAbort())) {
      throw new SandboxStartAbortedError(
        `resume aborted: stop requested for sandbox ${handle.id}`,
      );
    }
  };
  await abortIfStopRequested();
  try {
    await handle.refresh();
  } catch (refreshErr) {
    if (isSandboxGoneError(refreshErr)) {
      throw new SandboxGoneError(
        `sandbox gone on refresh: ${errorMessage(refreshErr, "refresh failed")}`,
      );
    }
    throw refreshErr;
  }
  if (handle.state === "gone" || handle.state === "error") {
    throw new SandboxGoneError(`sandbox unresumable state: ${handle.state}`);
  }
  await ensureSandboxRunning(handle, {
    timeoutSeconds: RESUME_READY_TIMEOUT_SECONDS,
    skipDocker: true,
    skipExecProbe: true,
    resumeAfterStop: true,
    onRestoring: opts.onRestoring,
  });
  await abortIfStopRequested();
  await restoreRuntimeCredentials(ctx, handle, opts.repoId);
  await abortIfStopRequested();
  await opts.onEarlyReady();
  await Promise.all([ensureSwapFile(handle), ensureDockerDaemon(handle)]);
  await abortIfStopRequested();
  if (isOwnFolderSandbox(handle.id)) return;
  const userBranch = await getUserCheckedOutBranch(handle, opts.branchName);
  if (userBranch) {
    logSession(
      `resumeReusedSandbox keeping user branch ${userBranch} (session branch=${opts.branchName})`,
    );
    return;
  }
  if (!(await hasLocalBranch(handle, opts.branchName))) {
    await syncSessionRefsForRestore(
      handle,
      opts.repoOwner,
      opts.repoName,
      opts.branchName,
      opts.baseBranch,
      { refreshBase: true },
    );
  }
  await checkoutSessionBranchWithRetry(
    handle,
    opts.branchName,
    opts.baseBranch,
  );
}

async function syncSessionRefsForRestore(
  sandbox: SandboxHandle,
  repoOwner: string,
  repoName: string,
  branchName: string,
  baseBranch: string,
  opts?: { refreshBase?: boolean },
): Promise<void> {
  const branchesToFetch = opts?.refreshBase
    ? [baseBranch, branchName]
    : [branchName];
  let fetchedSessionBranches: string[] = [];
  try {
    fetchedSessionBranches = await fetchBranchRefs(
      sandbox,
      repoOwner,
      repoName,
      branchesToFetch,
      {
        prune: false,
        timeoutSeconds: 60,
        retryAttempts: 1,
      },
    );
  } catch (error) {
    logSession(
      `syncSessionRefsForRestore session branch fetch failed, continuing with local snapshot refs (repo=${repoOwner}/${repoName}, branch=${branchName}, base=${baseBranch}): ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  logSession(
    `syncSessionRefsForRestore fetched session branch candidates=${fetchedSessionBranches.join(",") || "none"} (repo=${repoOwner}/${repoName}, branch=${branchName})`,
  );
  if (fetchedSessionBranches.includes(branchName)) {
    logSession(
      `syncSessionRefsForRestore fetched existing remote session branch (repo=${repoOwner}/${repoName}, branch=${branchName})`,
    );
    return;
  }
  logSession(
    `syncSessionRefsForRestore remote session branch missing, falling back to base branch restore (repo=${repoOwner}/${repoName}, branch=${branchName}, base=${baseBranch})`,
  );
}

export async function installSnapshotDependenciesWithRetry(
  sandbox: SandboxHandle,
  rootDir: string,
): Promise<void> {
  const pm = await detectPackageManager(sandbox, rootDir);
  const workspaceRoot = workspaceDirShell();
  const dir = rootDir ? `${workspaceRoot}/${rootDir}` : workspaceRoot;
  const installCwd = pm === "pnpm" ? workspaceRoot : dir;
  const installCommand = dependencyInstallCommand(pm, installCwd);
  const timeoutSeconds = pm === "pnpm" ? 240 : 180;

  await retryGitNetworkOperation(
    "installSnapshotDependencies",
    `rootDir=${rootDir || "."}, pm=${pm}`,
    () => execHandle(sandbox, installCommand, timeoutSeconds),
    { isRetryable: isRetryableSessionStepError },
  );
}

export async function lockfileDrifted(
  sandbox: SandboxHandle,
  rootDir: string,
  bakedSha: string,
): Promise<{ node: boolean; python: boolean }> {
  const pm = await detectPackageManager(sandbox, rootDir);
  const lockfile =
    pm === "pnpm"
      ? "pnpm-lock.yaml"
      : pm === "yarn"
        ? "yarn.lock"
        : "package-lock.json";
  const lockPath =
    pm === "pnpm" || !rootDir ? lockfile : `${rootDir}/${lockfile}`;
  const workspaceRoot = workspaceDirShell();
  const out = await execHandle(
    sandbox,
    [
      `cd ${workspaceRoot}`,
      `(git diff --quiet ${bakedSha} HEAD -- ${lockPath} && printf NODE_SAME || printf NODE_DRIFT)`,
      `printf ' '`,
      `(git diff --quiet ${bakedSha} HEAD -- requirements.txt requirements/ pyproject.toml && printf PY_SAME || printf PY_DRIFT)`,
    ].join(" && "),
    30,
  );
  const node = out.includes("NODE_DRIFT");
  const python = out.includes("PY_DRIFT");
  logSession(
    `lockfileDrifted pm=${pm} lockPath=${lockPath} bakedSha=${bakedSha.slice(0, 8)} node=${node} python=${python}`,
  );
  return { node, python };
}

type TryReuseSandboxOptions = {
  fallbackOnPrepareError?: boolean;
};

async function tryReuseSandboxWith<T>(
  label: string,
  get: (id: string) => Promise<T>,
  existingSandboxId: string | undefined,
  prepareFn: (sandbox: T) => Promise<void>,
  options?: TryReuseSandboxOptions,
): Promise<T | null> {
  if (!existingSandboxId) return null;
  let sandbox: T;
  try {
    sandbox = await get(existingSandboxId);
  } catch (error) {
    if (isSandboxGoneError(error)) {
      logSession(
        `${label} found missing sandbox ${existingSandboxId}; creating replacement`,
      );
      return null;
    }
    throw error;
  }

  try {
    await prepareFn(sandbox);
  } catch (error) {
    const message = errorMessage(error, "preparation failed");
    if (isSandboxGoneError(error)) {
      logSession(
        `${label} found unresumable sandbox ${existingSandboxId}; creating replacement: ${message}`,
      );
      return null;
    }
    if (options?.fallbackOnPrepareError === false) {
      throw error;
    }
    logSession(
      `${label} preparation failed for ${existingSandboxId}; creating replacement: ${message}`,
    );
    return null;
  }

  return sandbox;
}

async function refuseReplacementIfStillAlive(
  client: SandboxClient,
  existingSandboxId: string,
): Promise<void> {
  let handle: SandboxHandle;
  try {
    handle = await client.get(existingSandboxId);
  } catch (error) {
    if (isSandboxGoneError(error)) return;
    throw error instanceof Error
      ? error
      : new Error(errorMessage(error, "sandbox lookup failed"));
  }
  const classification = await handle.classifyForReconcile();
  if (classification !== "alive") return;
  throw new Error(
    `refusing to replace live sandbox ${existingSandboxId} after reuse failed`,
  );
}

function tryReuseSandboxHandle(
  client: SandboxClient,
  existingSandboxId: string | undefined,
  prepareFn: (sandbox: SandboxHandle) => Promise<void>,
  options?: TryReuseSandboxOptions,
): Promise<SandboxHandle | null> {
  return tryReuseSandboxWith(
    "tryReuseSandboxHandle",
    (id) => client.get(id),
    existingSandboxId,
    prepareFn,
    options,
  );
}

type SessionSandboxPreparationArgs = {
  startAttempt?: number;
  sessionId: Id<"sessions">;
  existingSandboxId: string | undefined;
  installationId: number;
  repoOwner: string;
  repoName: string;
  branchName: string;
  baseBranch: string;
  repoId: Id<"githubRepos">;
  startDesktop: boolean;
  hasLinkedRepos?: boolean;
};

type PreparedSessionSandbox = {
  sandbox: SandboxHandle;
  isNew: boolean;
  usedSnapshot: boolean;
  sandboxDetails: string;
  branchName: string;
  devPort?: number;
  devCommand?: string;
  resumeFellBack: boolean;
};

async function emitProgress(
  ctx: GenericActionCtx<DataModel>,
  entityId: string,
  completedSteps: ProgressStep[],
  activeLabel: string,
): Promise<void> {
  const steps: ProgressStep[] = [
    ...completedSteps,
    { type: "tool", label: activeLabel, status: "active" },
  ];
  await ctx.runMutation(internal.streaming.internalSet, {
    entityId,
    currentActivity: JSON.stringify(steps),
  });
}

async function clearProgress(
  ctx: GenericActionCtx<DataModel>,
  entityId: string,
): Promise<void> {
  await ctx.runMutation(internal.streaming.internalSet, {
    entityId,
    currentActivity: JSON.stringify([]),
  });
}

function emitSessionProgress(
  ctx: GenericActionCtx<DataModel>,
  sessionId: Id<"sessions">,
  completedSteps: ProgressStep[],
  activeLabel: string,
): Promise<void> {
  return emitProgress(
    ctx,
    sandboxStartupEntityId({ kind: "session", sessionId }),
    completedSteps,
    activeLabel,
  );
}

function completeSessionProgress(
  ctx: GenericActionCtx<DataModel>,
  sessionId: Id<"sessions">,
): Promise<void> {
  return clearProgress(
    ctx,
    sandboxStartupEntityId({ kind: "session", sessionId }),
  );
}

const STAGED_TURN_WAIT_MS = 3_000;
const STAGED_TURN_POLL_MS = 100;

async function launchStagedChatDaemons(
  ctx: GenericActionCtx<DataModel>,
  sessionId: Id<"sessions">,
  waitMs = STAGED_TURN_WAIT_MS,
): Promise<void> {
  const startedAt = Date.now();
  try {
    do {
      const staged = await ctx.runQuery(
        internal.sessions.stagedChatDaemonPrewarms,
        { sessionId },
      );
      if (staged.length > 0) {
        await Promise.all(
          staged.map((prewarmArgs) =>
            prewarmSessionChatDaemon(ctx, prewarmArgs),
          ),
        );
        logSession(
          `launchStagedChatDaemons sessionId=${sessionId} chats=${staged.length} elapsed=${Date.now() - startedAt}ms`,
        );
        return;
      }
      await sleep(STAGED_TURN_POLL_MS);
    } while (Date.now() - startedAt < waitMs);
  } catch (error) {
    logSession(
      `launchStagedChatDaemons failed sessionId=${sessionId}: ${errorMessage(error, "launch failed")}`,
    );
  }
}

async function prepareSessionSandboxInternal(
  ctx: GenericActionCtx<DataModel>,
  args: SessionSandboxPreparationArgs,
): Promise<PreparedSessionSandbox> {
  const startedAt = Date.now();
  const actionDetails = `sessionId=${args.sessionId}, repo=${args.repoOwner}/${args.repoName}, branch=${args.branchName}, base=${args.baseBranch}, existingSandboxId=${args.existingSandboxId ?? "none"}`;
  const completedSteps: ProgressStep[] = [];

  await emitSessionProgress(
    ctx,
    args.sessionId,
    completedSteps,
    "Loading repository config...",
  );
  const [repo, launchSession, client] = await Promise.all([
    runLoggedSessionStep("loadSessionRepo", actionDetails, () =>
      ctx.runQuery(internal.githubRepos.getInternal, {
        id: args.repoId,
      }),
    ),
    ctx.runQuery(internal.sessions.getInternal, {
      id: args.sessionId,
    }),
    runLoggedSessionStep("resolveSessionSandboxClient", actionDetails, () =>
      resolveSandboxClientOnly(ctx, args.repoId),
    ),
  ]);
  const rootDir = repo?.rootDirectory ?? "";
  const computerId = launchSession?.computerId;
  const profile = {
    ...sessionSandboxProfile(launchSession ? sessionOwner(launchSession) : undefined),
    computerId,
    ownFolder: launchSession?.ownFolder
      ? {
          path: launchSession.ownFolder,
          repo: `${args.repoOwner}/${args.repoName}`,
        }
      : undefined,
  };
  const readOnly =
    launchSession !== null && isReadOnlySandboxOwner(sessionOwner(launchSession));
  completedSteps.push({
    type: "tool",
    label: "Loading repository config...",
    status: "complete",
  });
  const reuseId = isSupersededStart(
    launchSession?.sandboxStartAttempt,
    args.startAttempt,
  )
    ? args.existingSandboxId
    : (launchSession?.sandboxId ?? args.existingSandboxId);
  logSession(
    `prepareSessionSandbox client resolved (${actionDetails}, rootDir=${rootDir || "."})`,
  );
  completedSteps.push({
    type: "tool",
    label: "Resolving sandbox context...",
    status: "complete",
  });

  await emitSessionProgress(
    ctx,
    args.sessionId,
    completedSteps,
    "Checking existing sandbox...",
  );
  let reusedResult: PreparedSessionSandbox | null = null;
  let stagedDaemonLaunch: Promise<void> = Promise.resolve();
  const reusedHandle = await runLoggedSessionStep(
    "tryReuseSessionSandbox",
    actionDetails,
    () =>
      tryReuseSandboxHandle(
        client,
        reuseId,
        async (handle) => {
          const sandboxDetails = `${actionDetails}, sandboxId=${handle.id}`;
          await runLoggedSessionStep(
            "reuseSessionSandbox.prepare",
            sandboxDetails,
            () =>
              resumeReusedSandbox(ctx, handle, {
                repoOwner: args.repoOwner,
                repoName: args.repoName,
                branchName: args.branchName,
                baseBranch: args.baseBranch,
                onRestoring: () =>
                  emitSessionProgress(
                    ctx,
                    args.sessionId,
                    completedSteps,
                    "Resuming sandbox...",
                  ),
                repoId: args.repoId,
                onEarlyReady: async () => {
                  await ctx.runMutation(internal.sessions.sandboxReady, {
                    sessionId: args.sessionId,
                    startAttempt: args.startAttempt,
                    sandboxId: handle.id,
                    branchName: args.branchName,
                    isNew: false,
                    usedSnapshot: false,
                    markServicesPending: true,
                  });
                  stagedDaemonLaunch = launchStagedChatDaemons(
                    ctx,
                    args.sessionId,
                  );
                },
                shouldAbort: () =>
                  sessionStopRequested(ctx, args.sessionId, args.startAttempt),
              }),
          );
          if (!args.hasLinkedRepos) {
            await ctx.runMutation(internal.sessions.clearSandboxSetupPending, {
              sessionId: args.sessionId,
              startAttempt: args.startAttempt,
            });
          }
          if (!profile.runsServices) {
            reusedResult = {
              sandbox: handle,
              isNew: false,
              usedSnapshot: false,
              sandboxDetails,
              branchName: args.branchName,
              devPort: undefined,
              devCommand: undefined,
              resumeFellBack: false,
            };
            return;
          }
          const services = await runLoggedSessionStep(
            "reuseSessionSandbox.startSessionServices",
            sandboxDetails,
            () =>
              startServicesWithRestoreAlert(
                ctx,
                args.sessionId,
                handle,
                rootDir,
                repo,
              ),
          );
          const devPort = services.port;
          const devCommand = services.devCommand;
          if (args.startDesktop) {
            await runLoggedSessionStep(
              "reuseSessionSandbox.startDesktop",
              sandboxDetails,
              () => startDesktopWithChrome(handle),
            );
          }
          await abortReuseIfSessionStopped(
            ctx,
            args.sessionId,
            handle.id,
            args.startAttempt,
          );
          if (!profile.ownFolder) {
            await emitSessionProgress(
              ctx,
              args.sessionId,
              completedSteps,
              "Launching background commands...",
            );
            const reuseBgRan = await runBackgroundCommandsStep(
              ctx,
              "reuseSessionSandbox.runBackgroundCommands",
              sandboxDetails,
              {
                sandboxId: handle.id,
                repoId: args.repoId,
                sessionId: args.sessionId,
              },
            );
            if (reuseBgRan) {
              completedSteps.push({
                type: "tool",
                label: "Launching background commands...",
                status: "complete",
              });
            }
            await runStartupCommandsStep(
              ctx,
              "reuseSessionSandbox.runStartupCommands",
              sandboxDetails,
              {
                sandboxId: handle.id,
                repoId: args.repoId,
                rerun:
                  launchSession?.previewOf !== undefined
                    ? "never"
                    : "whenChanged",
              },
            );
          }
          await abortReuseIfSessionStopped(
            ctx,
            args.sessionId,
            handle.id,
            args.startAttempt,
          );
          const linkedRows = await ctx.runQuery(
            internal.sessions.listLinkedReposInternal,
            { sessionId: args.sessionId },
          );
          for (const linkedRow of linkedRows) {
            if (
              linkedRow.clonedAt === undefined ||
              !linkedRow.devCommand ||
              linkedRow.devPort === undefined
            ) {
              continue;
            }
            await runLoggedSessionStep(
              "reuseSessionSandbox.launchLinkedRepoDevServer",
              `${sandboxDetails}, linkedRepo=${linkedRow.name}`,
              () =>
                launchLinkedRepoDevServerInConsole(
                  handle,
                  `${sandboxOwnerKey({ kind: "session", sessionId: args.sessionId })}-${linkedRow.name}`,
                  linkedRow.path,
                  linkedRow.devCommand ?? "",
                  linkedRow.devPort ?? 0,
                ),
            );
          }
          reusedResult = {
            sandbox: handle,
            isNew: false,
            usedSnapshot: false,
            sandboxDetails,
            branchName: args.branchName,
            devPort,
            devCommand,
            resumeFellBack: false,
          };
        },
        { fallbackOnPrepareError: false },
      ),
  ).finally(() => stagedDaemonLaunch);
  if (reusedHandle && reusedResult) {
    if (launchSession?.forkRestartsSource) {
      await ctx.runMutation(internal.sessions.settleForkSource, {
        sessionId: args.sessionId,
        sourceGone: false,
      });
    }
    await completeSessionProgress(ctx, args.sessionId);
    logSession(
      `prepareSessionSandboxInternal summary: elapsed=${formatDurationMsShort(Date.now() - startedAt)}, path=vercel-reuse, isNew=false, usedSnapshot=false (${actionDetails})`,
    );
    return reusedResult;
  }
  if (reuseId) {
    await refuseReplacementIfStillAlive(client, reuseId);
  }
  completedSteps.push({
    type: "tool",
    label: "Checking existing sandbox...",
    status: "complete",
  });

  const resolvedContext = await runLoggedSessionStep(
    "resolveSessionSandboxContext",
    actionDetails,
    () =>
      resolveSandboxContext(ctx, args.repoId, {
        repoGroupId: launchSession?.repoGroupId,
        branch: args.branchName,
      }),
  );
  const computerSnapshot =
    computerId && profile.holdsRepo && !profile.ownFolder
      ? await ctx.runMutation(internal.computerSnapshots.forNewChat, {
          computerId,
          repoId: args.repoId,
        })
      : null;
  const { sandboxEnvVars, snapshotName } = profile.holdsRepo
    ? {
        sandboxEnvVars: resolvedContext.sandboxEnvVars,
        snapshotName: computerId ? (computerSnapshot ?? undefined) : resolvedContext.snapshotName,
      }
    : {
        sandboxEnvVars: aveSandboxEnv(resolvedContext.sandboxEnvVars),
        snapshotName: undefined,
      };
  const forkFrom =
    reuseId === undefined ? launchSession?.forkSourceSandboxId : undefined;
  const bootsFromImage = Boolean(snapshotName) || forkFrom !== undefined;
  if (forkFrom) {
    try {
      await client.get(forkFrom);
    } catch (error) {
      if (isSandboxGoneError(error)) {
        await ctx.runMutation(internal.sessions.settleForkSource, {
          sessionId: args.sessionId,
          sourceGone: true,
        });
        throw new Error(
          "The session this was forked from no longer has a sandbox, so its data can't be copied. Start again to boot without it.",
        );
      }
      throw error;
    }
  }

  if (reuseId) {
    await emitSessionProgress(
      ctx,
      args.sessionId,
      completedSteps,
      "Previous sandbox expired — creating a fresh one...",
    );
    completedSteps.push({
      type: "tool",
      label: "Previous sandbox expired — creating a fresh one...",
      status: "complete",
    });
  }

  await emitSessionProgress(
    ctx,
    args.sessionId,
    completedSteps,
    "Creating sandbox...",
  );

  let earlyReadyEmitted = false;
  const preparingAt = Date.now();
  const preparing = runLoggedSessionStep(
    "createSessionSandboxAndPrepareRepo",
    `${actionDetails}, forkFrom=${forkFrom ?? "none"}, snapshot=${snapshotName ?? "none"}`,
    () =>
      createSandboxAndPrepareRepo(
        ctx,
        client,
        args.installationId,
        args.repoOwner,
        args.repoName,
        sandboxEnvVars,
        SESSION_LIFECYCLE,
        snapshotName,
        async (sandbox) => {
          if (earlyReadyEmitted) return;
          earlyReadyEmitted = true;
          const configured = repo ? devOverrides(repo) : undefined;
          await ctx.runMutation(internal.sessions.sandboxReady, {
            sessionId: args.sessionId,
            startAttempt: args.startAttempt,
            sandboxId: sandbox.id,
            branchName: args.branchName,
            isNew: true,
            usedSnapshot: bootsFromImage,
            resumeFellBack: reuseId !== undefined,
            markSetupPending: bootsFromImage || args.hasLinkedRepos === true,
            markServicesPending: true,
            ...(configured?.devPort !== undefined
              ? { devPort: configured.devPort }
              : {}),
            ...(configured?.devCommand !== undefined
              ? { devCommand: configured.devCommand }
              : {}),
          });
          stagedDaemonLaunch = launchStagedChatDaemons(ctx, args.sessionId);
        },
        undefined,
        { mode: "none" },
        undefined,
        !profile.runsServices,
        forkFrom,
        undefined,
        true,
        profile,
        !profile.holdsRepo
          ? { kind: "none" }
          : readOnly
            ? {
                kind: "read",
                repo: { githubId: repo?.githubId, name: args.repoName },
              }
            : SANDBOX_GIT_WRITE,
      ),
  ).catch(async (error) => {
    await stagedDaemonLaunch;
    throw error;
  });
  const prepared = forkFrom
    ? await preparing.finally(() =>
        ctx.runMutation(internal.sessions.settleForkSource, {
          sessionId: args.sessionId,
          sourceGone: false,
        }),
      )
    : await preparing;
  if (computerId && computerSnapshot && !prepared.usedSnapshot) {
    await ctx.runMutation(internal.computerSnapshots.markLost, {
      computerId,
      repoId: args.repoId,
      ref: computerSnapshot,
    });
  }
  await measureServer(ctx, "workspacePrepare", preparingAt);
  const handle = prepared.sandbox;
  const sandboxDetails = `${actionDetails}, sandboxId=${handle.id}, usedSnapshot=${prepared.usedSnapshot ? "true" : "false"}`;
  let resolvedDevPort: number | undefined;
  let resolvedDevCommand: string | undefined;
  try {
    completedSteps.push({
      type: "tool",
      label: "Creating sandbox...",
      status: "complete",
    });

    const bakedShaPromise: Promise<string | null> = prepared.usedSnapshot
      ? execHandle(handle, `cd ${workspaceDirShell()} && git rev-parse HEAD`, 15)
          .then((output) => output.trim())
          .catch((revParseError: unknown) => {
            logSession(
              `newSessionSandbox baked HEAD capture failed, forcing install (${sandboxDetails}): ${errorMessage(revParseError, "rev-parse failed")}`,
            );
            return null;
          })
      : Promise.resolve(null);

    let bakedSha: string | null = null;
    if (!profile.ownFolder) {
      await emitSessionProgress(
        ctx,
        args.sessionId,
        completedSteps,
        "Syncing repository refs...",
      );
      const syncingAt = Date.now();
      if (profile.holdsRepo) {
        await runLoggedSessionStep(
          "newSessionSandbox.syncSessionRefsForRestore",
          sandboxDetails,
          () =>
            syncSessionRefsForRestore(
              handle,
              args.repoOwner,
              args.repoName,
              args.branchName,
              args.baseBranch,
              { refreshBase: true },
            ),
        );
      }
      completedSteps.push({
        type: "tool",
        label: "Syncing repository refs...",
        status: "complete",
      });
      bakedSha = await bakedShaPromise;

      await emitSessionProgress(
        ctx,
        args.sessionId,
        completedSteps,
        "Checking out branch...",
      );
      await runLoggedSessionStep(
        "newSessionSandbox.checkoutSessionBranch",
        sandboxDetails,
        () =>
          checkoutSessionBranchWithRetry(
            handle,
            args.branchName,
            args.baseBranch,
          ),
      );
      await measureServer(ctx, "gitSync", syncingAt);
      completedSteps.push({
        type: "tool",
        label: "Checking out branch...",
        status: "complete",
      });
    }

    if (!args.hasLinkedRepos) {
      await ctx.runMutation(internal.sessions.clearSandboxSetupPending, {
        sessionId: args.sessionId,
        startAttempt: args.startAttempt,
      });
    }

    if (prepared.usedSnapshot && profile.runsServices) {
      await emitSessionProgress(
        ctx,
        args.sessionId,
        completedSteps,
        "Updating dependencies...",
      );
      let drift = { node: true, python: true };
      if (bakedSha) {
        drift = await runLoggedSessionStep(
          "newSessionSandbox.checkLockfileDrift",
          sandboxDetails,
          () => lockfileDrifted(handle, rootDir, bakedSha),
        );
      }
      if (drift.node) {
        await runLoggedSessionStep(
          "newSessionSandbox.installDependencies",
          sandboxDetails,
          () => installSnapshotDependenciesWithRetry(handle, rootDir),
        );
      }
      if (drift.python) {
        await runLoggedSessionStep(
          "newSessionSandbox.installPythonDependencies",
          sandboxDetails,
          async () => {
            const result = await installPythonDependenciesBestEffort(handle);
            if (result.attempted && !result.ok) {
              logSession(
                "newSessionSandbox.installPythonDependencies: pip failed (continuing)",
              );
            }
          },
        );
      }
      completedSteps.push({
        type: "tool",
        label: "Updating dependencies...",
        status: "complete",
      });
    }

    if (!profile.runsServices) {
      await completeSessionProgress(ctx, args.sessionId);
      logSession(
        `prepareSessionSandboxInternal summary: elapsed=${formatDurationMsShort(Date.now() - startedAt)}, path=new-coordinator, isNew=true, usedSnapshot=${prepared.usedSnapshot} (${sandboxDetails})`,
      );
      return {
        sandbox: handle,
        isNew: true,
        usedSnapshot: prepared.usedSnapshot,
        sandboxDetails,
        branchName: args.branchName,
        devPort: undefined,
        devCommand: undefined,
        resumeFellBack: reuseId !== undefined,
      };
    }

    await emitSessionProgress(
      ctx,
      args.sessionId,
      completedSteps,
      "Starting dev server...",
    );
    await prepared.dockerReady;
    const services = await runLoggedSessionStep(
      "newSessionSandbox.startSessionServices",
      sandboxDetails,
      () =>
        startServicesWithRestoreAlert(
          ctx,
          args.sessionId,
          handle,
          rootDir,
          repo,
        ),
    );
    resolvedDevPort = services.port;
    resolvedDevCommand = services.devCommand;
    completedSteps.push({
      type: "tool",
      label: "Starting dev server...",
      status: "complete",
    });

    if (args.startDesktop) {
      await emitSessionProgress(
        ctx,
        args.sessionId,
        completedSteps,
        "Starting desktop environment...",
      );
      await runLoggedSessionStep(
        "newSessionSandbox.startDesktop",
        sandboxDetails,
        () => startDesktopWithChrome(handle),
      );
      completedSteps.push({
        type: "tool",
        label: "Starting desktop environment...",
        status: "complete",
      });
    }

    if (!profile.ownFolder) {
      await emitSessionProgress(
        ctx,
        args.sessionId,
        completedSteps,
        "Launching background commands...",
      );
      const bgRan = await runBackgroundCommandsStep(
        ctx,
        "newSessionSandbox.runBackgroundCommands",
        sandboxDetails,
        {
          sandboxId: handle.id,
          repoId: args.repoId,
          sessionId: args.sessionId,
        },
      );
      if (bgRan) {
        completedSteps.push({
          type: "tool",
          label: "Launching background commands...",
          status: "complete",
        });
      }

      await emitSessionProgress(
        ctx,
        args.sessionId,
        completedSteps,
        "Running startup commands...",
      );
      const startupCommandErrors = await runStartupCommandsStep(
        ctx,
        "newSessionSandbox.runStartupCommands",
        sandboxDetails,
        {
          sandboxId: handle.id,
          repoId: args.repoId,
          rerun: prepared.usedSnapshot ? "always" : "whenChanged",
        },
      );
      if (startupCommandErrors.length > 0) {
        await ctx.runMutation(internal.sessions.sandboxStartupWarning, {
          sessionId: args.sessionId,
          startAttempt: args.startAttempt,
          error: startupCommandErrors
            .map((e) => (e.length > 500 ? `${e.slice(0, 500)}…` : e))
            .join("\n")
            .slice(0, 4000),
        });
      }
      completedSteps.push({
        type: "tool",
        label: "Running startup commands...",
        status: "complete",
      });
    }

    await completeSessionProgress(ctx, args.sessionId);
    logSession(
      `prepareSessionSandboxInternal summary: elapsed=${formatDurationMsShort(Date.now() - startedAt)}, path=new, isNew=true, usedSnapshot=${prepared.usedSnapshot} (${sandboxDetails})`,
    );
    return {
      sandbox: handle,
      isNew: true,
      usedSnapshot: prepared.usedSnapshot,
      sandboxDetails,
      branchName: args.branchName,
      devPort: resolvedDevPort,
      devCommand: resolvedDevCommand,
      resumeFellBack: reuseId !== undefined,
    };
  } catch (setupError) {
    const setupMessage = errorMessage(setupError, "setup failed");
    if (earlyReadyEmitted) {
      console.warn(
        `[sandbox][sessions] post-ready setup failed for ${handle.id}; keeping sandbox (session already active): ${setupMessage}`,
      );
      await ctx.runMutation(internal.sessions.clearSandboxSetupPending, {
        sessionId: args.sessionId,
        startAttempt: args.startAttempt,
      });
      await ctx.runMutation(internal.sessions.sandboxStartupWarning, {
        sessionId: args.sessionId,
        startAttempt: args.startAttempt,
        error: setupMessage,
      });
      try {
        await completeSessionProgress(ctx, args.sessionId);
      } catch {}
      logSession(
        `prepareSessionSandboxInternal summary: elapsed=${formatDurationMsShort(Date.now() - startedAt)}, path=new-soft-keep, isNew=true, usedSnapshot=${prepared.usedSnapshot} (${sandboxDetails})`,
      );
      return {
        sandbox: handle,
        isNew: true,
        usedSnapshot: prepared.usedSnapshot,
        sandboxDetails,
        branchName: args.branchName,
        devPort: resolvedDevPort,
        devCommand: resolvedDevCommand,
        resumeFellBack: reuseId !== undefined,
      };
    }
    console.warn(
      `[sandbox][sessions] deleting failed new session sandbox ${handle.id}: ${setupMessage}`,
    );
    await deleteSandboxAndCredentials(ctx, handle);
    throw setupError;
  } finally {
    await stagedDaemonLaunch;
    if (earlyReadyEmitted) {
      await launchStagedChatDaemons(ctx, args.sessionId, 0);
    }
  }
}

export const performForcePushBranch = internalAction({
  args: {
    sessionId: v.id("sessions"),
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
    repoOwner: v.string(),
    repoName: v.string(),
    branchName: v.string(),
    sessionRepoId: v.optional(v.id("sessionRepos")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const sandbox = await getSandboxHandle(ctx, args.repoId, args.sandboxId);
      let owner = args.repoOwner;
      let name = args.repoName;
      let branchName = args.branchName;
      let workspaceDir: string | undefined;
      if (args.sessionRepoId !== undefined) {
        const linkedRepos = await ctx.runQuery(
          internal.sessions.listLinkedReposInternal,
          { sessionId: args.sessionId },
        );
        const linkedRepo = linkedRepos.find(
          (row) => row._id === args.sessionRepoId,
        );
        if (!linkedRepo) {
          throw new Error(
            `Linked repo ${args.sessionRepoId} not found for force-push`,
          );
        }
        owner = linkedRepo.owner;
        name = linkedRepo.name;
        branchName = linkedRepo.branchName;
        workspaceDir = linkedRepo.path;
      }
      await forcePushBranchToOrigin(sandbox, owner, name, branchName, {
        workspaceDir,
      });
      await ctx.runMutation(internal.sessionWorkflow.postSystemAlert, {
        sessionId: args.sessionId,
        content: "Force-pushed session branch to GitHub",
      });
    } catch (error) {
      const errorDetail = errorMessage(error, "Force-push failed");
      console.error(
        `[sandbox][sessions] performForcePushBranch failed sessionId=${args.sessionId}: ${errorDetail}`,
      );
      await ctx.runMutation(internal.sessionWorkflow.postSystemAlert, {
        sessionId: args.sessionId,
        content: "Force-push failed",
        errorDetail,
      });
    }
    return null;
  },
});

export const startSessionSandbox = internalAction({
  args: {
    sessionId: v.id("sessions"),
    existingSandboxId: v.optional(v.string()),
    installationId: v.number(),
    repoOwner: v.string(),
    repoName: v.string(),
    branchName: v.string(),
    baseBranch: v.string(),
    repoId: v.optional(v.id("githubRepos")),
    hasLinkedRepos: v.optional(v.boolean()),
    startAttempt: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const actionStartedAt = Date.now();
    const actionDetails = `sessionId=${args.sessionId}, repo=${args.repoOwner}/${args.repoName}, branch=${args.branchName}, base=${args.baseBranch}, existingSandboxId=${args.existingSandboxId ?? "none"}, linkedRepos=${args.hasLinkedRepos === true}`;
    logSession(`startSessionSandbox invoked (${actionDetails})`);
    try {
      if (!args.repoId) {
        throw new Error("repoId is required for startSessionSandbox");
      }
      const sessionBefore = await ctx.runQuery(internal.sessions.getInternal, {
        id: args.sessionId,
      });
      if (
        sessionBefore &&
        (sessionBefore.status === "stopping" ||
          sessionBefore.status === "closed")
      ) {
        console.log(
          `[sandbox][sessions] startSessionSandbox aborted sessionId=${args.sessionId} status=${sessionBefore.status}`,
        );
        return null;
      }
      const prepared = await prepareSessionSandboxInternal(ctx, {
        sessionId: args.sessionId,
        startAttempt: args.startAttempt,
        existingSandboxId: args.existingSandboxId,
        installationId: args.installationId,
        repoOwner: args.repoOwner,
        repoName: args.repoName,
        branchName: args.branchName,
        baseBranch: args.baseBranch,
        repoId: args.repoId,
        startDesktop: false,
        hasLinkedRepos: args.hasLinkedRepos === true,
      });
      await runLoggedSessionStep(
        prepared.isNew
          ? "newSessionSandbox.sandboxReady"
          : "reuseSessionSandbox.sandboxReady",
        prepared.sandboxDetails,
        () =>
          ctx.runMutation(internal.sessions.sandboxReady, {
            sessionId: args.sessionId,
            startAttempt: args.startAttempt,
            sandboxId: prepared.sandbox.id,
            branchName: prepared.branchName,
            isNew: prepared.isNew,
            resumeFellBack: prepared.resumeFellBack,
            usedSnapshot: prepared.isNew ? prepared.usedSnapshot : undefined,
            devPort: prepared.devPort,
            devCommand: prepared.devCommand,
          }),
      );
      logSession(
        `startSessionSandbox completed in ${formatDurationMsShort(Date.now() - actionStartedAt)} (${prepared.sandboxDetails})`,
      );
    } catch (e) {
      const stopId = args.existingSandboxId;
      const failedStart = {
        kind: "failed_start" as const,
        sessionId: args.sessionId,
        startAttempt: args.startAttempt,
      };
      if (e instanceof SandboxStartAbortedError) {
        console.log(
          `[sandbox][sessions] startSessionSandbox aborted by stop sessionId=${args.sessionId}: ${e.message}`,
        );
        if (args.repoId && stopId) {
          try {
            await ctx.runAction(internal.sandbox.stopSandbox, {
              sandboxId: stopId,
              repoId: args.repoId,
              guard: failedStart,
            });
          } catch (stopErr) {
            console.log(
              `[sandbox][sessions] stop after aborted start failed for ${stopId}: ${errorMessage(stopErr, "stop failed")}`,
            );
          }
        }
        return null;
      }
      const failMessage = errorMessage(e, "Unknown error");
      console.error(
        `[sandbox][sessions] startSessionSandbox failed after ${formatDurationMsShort(Date.now() - actionStartedAt)} (${actionDetails}): ${failMessage}`,
      );
      const sessionAfter = await ctx.runQuery(internal.sessions.getInternal, {
        id: args.sessionId,
      });
      if (
        isSupersededStart(sessionAfter?.sandboxStartAttempt, args.startAttempt)
      ) {
        return null;
      }
      if (
        sessionAfter &&
        sessionAfter.status === "active" &&
        sessionAfter.sandboxId
      ) {
        console.warn(
          `[sandbox][sessions] startSessionSandbox failed after early-ready; keeping active sessionId=${args.sessionId} sandboxId=${sessionAfter.sandboxId}: ${failMessage}`,
        );
        await ctx.runMutation(internal.sessions.clearSandboxSetupPending, {
          sessionId: args.sessionId,
          startAttempt: args.startAttempt,
        });
        await ctx.runMutation(internal.sessions.clearSandboxServicesPending, {
          sessionId: args.sessionId,
          startAttempt: args.startAttempt,
        });
        await ctx.runMutation(internal.sessions.sandboxStartupWarning, {
          sessionId: args.sessionId,
          startAttempt: args.startAttempt,
          error: failMessage,
        });
        return null;
      }
      if (args.repoId && stopId) {
        try {
          await ctx.runAction(internal.sandbox.stopSandbox, {
            sandboxId: stopId,
            repoId: args.repoId,
            guard: failedStart,
          });
          console.log(
            `[sandbox][sessions] stopped sandbox ${stopId} after start failure`,
          );
        } catch (stopErr) {
          console.log(
            `[sandbox][sessions] stop after start failure failed for ${stopId}: ${errorMessage(stopErr, "stop failed")}`,
          );
        }
      }
      await ctx.runMutation(internal.sessions.sandboxError, {
        sessionId: args.sessionId,
        startAttempt: args.startAttempt,
        error: failMessage,
      });
    }
    return null;
  },
});

export const prepareSessionSandbox = internalAction({
  args: {
    sessionId: v.id("sessions"),
    existingSandboxId: v.optional(v.string()),
    installationId: v.number(),
    repoOwner: v.string(),
    repoName: v.string(),
    branchName: v.string(),
    baseBranch: v.string(),
    repoId: v.id("githubRepos"),
    startDesktop: v.optional(v.boolean()),
  },
  returns: v.object({
    sandboxId: v.string(),
  }),
  handler: async (ctx, args) => {
    const prepared = await prepareSessionSandboxInternal(ctx, {
      sessionId: args.sessionId,
      existingSandboxId: args.existingSandboxId,
      installationId: args.installationId,
      repoOwner: args.repoOwner,
      repoName: args.repoName,
      branchName: args.branchName,
      baseBranch: args.baseBranch,
      repoId: args.repoId,
      startDesktop: args.startDesktop === true,
    });
    await ctx.runMutation(internal.sessions.clearSandboxServicesPending, {
      sessionId: args.sessionId,
    });
    return {
      sandboxId: prepared.sandbox.id,
    };
  },
});
