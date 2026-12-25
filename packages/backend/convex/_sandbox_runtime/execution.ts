"use node";

import { measureServer } from "../_measure";

import { ConvexError, v, type Infer, type ObjectType } from "convex/values";
import { quote } from "shell-quote";
import { DEFAULT_PREVIEW_PORT, DESKTOP_PORT, EDITOR_PORT, previewProxyPort } from "@eva/shared";
import { redactSecrets } from "@eva/shared/redactSecrets";
import { SandboxProviderError, type SandboxHandle } from "../_sandbox/provider";
import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { action, internalAction } from "../_generated/server";
import { api, internal } from "../_generated/api";
import { previewWakeKindValidator } from "../_validators/enums";
import {
  getAIModelProvider,
  launchReasoningLevel,
  normalizeAIModel,
  reasoningLevelValidator,
  turnEntityIdValidator,
  usesChatDaemon,
} from "../validators";
import {
  execHandle,
  resolveSandboxContext,
  getRunningSandboxHandle,
  getSandboxHandle,
  ensureSandboxRunning,
  ARCHIVED_SANDBOX_READY_TIMEOUT_SECONDS,
  errorMessage,
  signAndLaunchScript,
  PREFER_OOM_KILL_LINE,
  backgroundLaunchLine,
  sessionClaudeUuid,
  restartUnresponsiveSandbox,
} from "./helpers";
import { writeSandboxFile } from "./sandboxFiles";
import { computeStartupFingerprint } from "../_evaConfig/config";
import {
  readBranchAppCommands,
  readStartupMarker,
  startupMarkerMatches,
  writeStartupMarker,
} from "./startupMarker";
import { pollPreviewReadiness } from "./previewPoll";
import { CALLBACK_SCRIPT_FINGERPRINT } from "./callbackScriptFingerprint";
import {
  buildDaemonAliveCheckCmd,
  buildKillEntityRunnerCmd,
  entityDaemonPaths,
  SESSION_DAEMON_MUTATIONS,
} from "./daemonPaths";
import { uploadCallbackScriptBundle } from "./launch";
import { materializeAttachmentsToSandbox } from "./attachments";
import { buildAttachmentPromptNote } from "@eva/shared/attachmentLabels";
import { codexLaunchEnv } from "../_envVars/codexRefresh";
import { resolveProviderAccountCredentialRevision } from "../envVarResolver";
import {
  buildConvexBackgroundScriptBody,
  buildConvexReadinessProbe,
  isConvexBackendCommand,
} from "./convexLocalBackend";
import { ensureSwapFile } from "./swap";
import { restoreSeededRuntimeState as restoreSeededRuntimeStateInSandbox } from "./devServer";
import { isSandboxNetworkIssue } from "../_sandbox/networkIssue";
import { assertActionSandboxAccess } from "../functions";
import { sandboxGitTargetValidator } from "../sandboxGit";
import {
  isSandboxGoneError,
  isSandboxUnresponsiveError,
} from "./sandboxErrors";
import {
  shouldDeferDaemonRespawn,
  type DaemonTurnSnapshot,
} from "../_chat/daemonClaimPause";
import { isSandboxClosingStatus } from "../_sandbox/closingStatus";
import { buildPortListenProbeCommand } from "./httpReadyProbe";
import type { ProgressStep } from "./startupProgress";

async function probePreviewReady(
  handle: SandboxHandle,
  port: number,
): Promise<boolean> {
  try {
    const output = await execHandle(
      handle,
      [
        `listening=$(\n${buildPortListenProbeCommand(port)}\n)`,
        'if [ "$listening" = yes ]; then echo yes; exit 0; fi',
        `curl -s -o /dev/null -w "%{http_code}" --max-time 2 http://127.0.0.1:${port}`,
      ].join("\n"),
      5,
    );
    if (output.trim() === "yes") return true;
    const code = Number(output.trim());
    return code >= 200 && code < 500;
  } catch {
    return false;
  }
}
import {
  fetchOrigin,
  setupBranch,
  checkoutFetchedBaseBranch,
  createSandboxAndPrepareRepo,
  getOrCreateSandbox,
  isTransientTransportError,
  pushBranchToOrigin,
  commitAndPushCheckedOutBranch,
  commitWorkingTree,
  writeBranchPublishPolicy,
  type BranchPublishPolicy,
  EPHEMERAL_LIFECYCLE,
  SESSION_LIFECYCLE,
  restoreRuntimeCredentials,
} from "./git";
import { deleteSandboxAndCredentials } from "./gitCredentials";
import {
  ensurePreviewNavigationProxy,
  stopPreviewNavigationProxy,
  verifyWarmPreview,
  PREVIEW_TAB_PREFIX,
  VERCEL_PREVIEW_PROXY_PORT,
  VERCEL_DESKTOP_INTERNAL_PORT,
  VERCEL_EDITOR_INTERNAL_PORT,
} from "./previewProxy";
import { vercelAppListenPort } from "./vercelAppPorts";
import { previewSessionSecret, signUserPreviewGrant } from "../previewGrant";
import { getPreviewGrantPublicJwk } from "../_auth/previewCommentsToken";
import { PREVIEW_GRANT_PARAM } from "../previewGrantConfig";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { sessionSystemPrompt } from "../_sessions/coordinatorRules";
import { sessionOwner, sessionSandboxProfile, type SessionOwner } from "../_sessions/owner";
import { chatDaemonPrewarmArgsFields } from "../_sessions/daemonPrewarmArgs";
import { previewActivityHmacMessage } from "./callbackAuth";
import { resolvePublicConvexSiteUrl } from "../_env/publicConvexUrls";
import { tryGetEvaBaseUrl } from "../_env/webAppUrl";
import { PREVIEW_COMMENTS_UI_ROUTE } from "@eva/shared/previewCommentsUi";
import { sleep } from "../_shared/async";

function previewActivityParams(sandboxId: string): {
  activityUrl: string;
  activityHmac: string;
} {
  const secret = process.env.ENCRYPTION_KEY;
  const siteUrl = resolvePublicConvexSiteUrl(process.env);
  if (!secret || !siteUrl) return { activityUrl: "", activityHmac: "" };
  return {
    activityUrl: `${siteUrl}/api/preview/activity`,
    activityHmac: createHmac("sha256", secret)
      .update(previewActivityHmacMessage(sandboxId))
      .digest("hex"),
  };
}

function previewCommentsUiUrl(): string | undefined {
  const siteUrl = resolvePublicConvexSiteUrl(process.env);
  return siteUrl ? siteUrl + PREVIEW_COMMENTS_UI_ROUTE : undefined;
}

const sessionPersistenceIdValidator = v.string();

const PREWARM_LAUNCH_LEASE_WAIT_MS = 90_000;
const PREWARM_LAUNCH_LEASE_POLL_MS = 500;

export const validateSandbox = internalAction({
  args: {
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
    skipDocker: v.optional(v.boolean()),
  },
  returns: v.object({ healthy: v.boolean() }),
  handler: async (ctx, args) => {
    let sandbox: SandboxHandle | undefined;
    try {
      sandbox = await getSandboxHandle(ctx, args.repoId, args.sandboxId);
      const handle = sandbox;
      await ensureSandboxRunning(sandbox, {
        onStarted: () => restoreRuntimeCredentials(ctx, handle, args.repoId),
        timeoutSeconds: ARCHIVED_SANDBOX_READY_TIMEOUT_SECONDS,
        skipDocker: args.skipDocker,
      });
      return { healthy: true };
    } catch (e) {
      if (sandbox !== undefined && isSandboxUnresponsiveError(e)) {
        console.warn(
          `[sandbox] validateSandbox: sandbox ${args.sandboxId} is unresponsive (${errorMessage(e, "exec failed")}); attempting stop+resume`,
        );
        try {
          await restartUnresponsiveSandbox(sandbox);
          await restoreRuntimeCredentials(ctx, sandbox, args.repoId);
          return { healthy: true };
        } catch (restartError) {
          console.warn(
            `[sandbox] validateSandbox: stop+resume failed for ${args.sandboxId}: ${errorMessage(restartError, "restart failed")}; reporting unhealthy`,
          );
          return { healthy: false };
        }
      }
      console.error("Sandbox validation failed:", e);
      return { healthy: false };
    }
  },
});

async function resolveStartupCommands(
  ctx: ActionCtx,
  sandbox: SandboxHandle,
  repoId: Id<"githubRepos">,
): Promise<string[]> {
  const cached = await ctx.runQuery(internal.repoSnapshots.getAppRunCommands, {
    repoId,
  });
  if (!cached) return [];
  const branch = await readBranchAppCommands(sandbox, cached.rootDirectory);
  return branch?.startup ?? cached.startupCommands;
}

export const startupCommandsMarkerExists = internalAction({
  args: {
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
  },
  returns: v.boolean(),
  handler: async (ctx, args): Promise<boolean> => {
    const handle = await getSandboxHandle(ctx, args.repoId, args.sandboxId);
    const commands = await resolveStartupCommands(ctx, handle, args.repoId);
    return startupMarkerMatches(
      await readStartupMarker(handle),
      computeStartupFingerprint(commands),
    );
  },
});

export const restoreSeededRuntimeState = internalAction({
  args: {
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
  },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const sandbox = await getSandboxHandle(ctx, args.repoId, args.sandboxId);
    await restoreSeededRuntimeStateInSandbox(sandbox);
    return null;
  },
});

/**
 * When startup commands run again on a sandbox that already ran them:
 * `always`, `whenChanged` (the marker holds other commands), or `never` (a
 * project preview: startup commands may reset its database, e.g. a SQL seed;
 * its `sync` commands keep it current instead).
 */
export type StartupRerun = "always" | "whenChanged" | "never";

/**
 * Runs startup commands on a sandbox if configured. Exported for DIRECT calls
 * from sibling "use node" actions (sessions/tasks/projects startup): nesting it
 * via ctx.runAction dies after ~300s in Convex's runAction syscall bridge with
 * a message-less Error whenever a readiness gate legitimately waits longer —
 * the recurring "Sandbox startup unfinished" with no detail.
 */
export async function runStartupCommandsDirect(
  ctx: ActionCtx,
  args: { sandboxId: string; repoId: Id<"githubRepos">; rerun?: StartupRerun },
): Promise<{ ran: boolean; commandCount: number; errors: string[] }> {
  const sandbox = await getSandboxHandle(ctx, args.repoId, args.sandboxId);
  const rerun = args.rerun ?? "whenChanged";
  let commands: string[];
  let marker: string | null;
  try {
    [commands, marker] = await Promise.all([
      resolveStartupCommands(ctx, sandbox, args.repoId),
      rerun === "always" ? null : readStartupMarker(sandbox),
    ]);
  } catch (error) {
    const message = `Startup commands did not run, because Eva could not check if they ran before: ${errorMessage(error, "read failed")}`;
    console.error(`[sandbox] runStartupCommands: ${message}`);
    return { ran: false, commandCount: 0, errors: [message] };
  }

  if (commands.length === 0) {
    return { ran: false, commandCount: 0, errors: [] };
  }

  const fingerprint = computeStartupFingerprint(commands);
  if (rerun !== "always") {
    const done =
      rerun === "never" ? marker !== null : startupMarkerMatches(marker, fingerprint);
    if (done) {
      console.log(
        `[sandbox] runStartupCommands: already ran (rerun=${rerun}), skipping ${commands.length} commands`,
      );
      return { ran: false, commandCount: 0, errors: [] };
    }
  }

  console.log(
    `[sandbox] runStartupCommands: executing ${commands.length} startup command(s)${rerun === "always" ? " (forced)" : ""}`,
  );

  const errors: string[] = [];
  for (const command of commands) {
    const shown = redactSecrets(command);
    console.log(`[sandbox] runStartupCommands: running: ${shown}`);
    try {
      const output = await execHandle(sandbox, command, 600);
      console.log(`[sandbox] runStartupCommands: completed: ${shown}`);
      if (output.trim()) {
        console.log(`[sandbox] output: ${redactSecrets(output.slice(0, 500))}`);
      }
    } catch (e) {
      const msg = errorMessage(e, "command failed");
      console.error(`[sandbox] runStartupCommands: failed: ${shown}`, msg);
      errors.push(`${shown}: ${msg}`);
    }
  }

  if (errors.length === 0) {
    try {
      await writeStartupMarker(sandbox, fingerprint);
    } catch {
    }
  } else {
    console.error(
      `[sandbox] runStartupCommands: ${errors.length}/${commands.length} command(s) failed — NOT writing marker so the next resume retries`,
    );
  }

  return { ran: true, commandCount: commands.length, errors };
}

export const runStartupCommands = internalAction({
  args: {
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
    force: v.optional(v.boolean()),
  },
  returns: v.object({
    ran: v.boolean(),
    commandCount: v.number(),
    errors: v.array(v.string()),
  }),
  handler: (ctx, args) =>
    runStartupCommandsDirect(ctx, {
      sandboxId: args.sandboxId,
      repoId: args.repoId,
      rerun: args.force ? "always" : "whenChanged",
    }),
});

async function classifyBackgroundLaunchFailure(
  sandbox: SandboxHandle,
  error: unknown,
): Promise<"command-failed" | "unresponsive" | "not-running"> {
  const directSignal = isSandboxUnresponsiveError(error);
  const providerBadRequest =
    error instanceof SandboxProviderError && error.httpStatus === 400;
  if (!directSignal && !providerBadRequest) return "command-failed";

  try {
    await sandbox.refresh();
  } catch {
    return "not-running";
  }
  if (sandbox.state !== "running") return "not-running";
  if (directSignal) return "unresponsive";
  try {
    await execHandle(sandbox, "echo 1", 5);
    return "command-failed";
  } catch {
    return "unresponsive";
  }
}

const BG_ALIVE = "still-alive";
const BG_LOCK_WAIT_SECONDS = 15;

const ownedBgPidLines = (i: number): string[] => [
  `pid=$(cat /tmp/bg-${i}.pid 2>/dev/null || true)`,
  `if [ -n "$pid" ] && ! tr '\\0' ' ' < /proc/"$pid"/cmdline 2>/dev/null | grep -qF "/tmp/bg-cmd-${i}.sh"; then pid=; fi`,
];

export const runBackgroundCommands = internalAction({
  args: {
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
    onlyRestartDead: v.optional(v.boolean()),
    sessionId: v.optional(v.id("sessions")),
  },
  returns: v.object({
    ran: v.boolean(),
    commandCount: v.number(),
    errors: v.array(v.string()),
  }),
  handler: async (
    ctx,
    args,
  ): Promise<{ ran: boolean; commandCount: number; errors: string[] }> => {
    const cached = await ctx.runQuery(
      internal.repoSnapshots.getAppRunCommands,
      { repoId: args.repoId },
    );
    if (!cached) return { ran: false, commandCount: 0, errors: [] };

    const sandbox = await getSandboxHandle(ctx, args.repoId, args.sandboxId);
    const branch = await readBranchAppCommands(
      sandbox,
      cached.rootDirectory,
    ).catch(() => null);
    const commands = branch?.background ?? cached.backgroundCommands;

    if (commands.length === 0) {
      return { ran: false, commandCount: 0, errors: [] };
    }

    console.log(
      `[sandbox] runBackgroundCommands: launching ${commands.length} background command(s)${args.onlyRestartDead ? " (onlyRestartDead)" : ""}`,
    );

    await ensureSwapFile(sandbox);

    const errors: string[] = [];
    let launched = 0;
    let launchedConvex = false;
    let restartAttempted = false;
    for (let i = 0; i < commands.length; i++) {
      const command = commands[i];
      const shown = redactSecrets(command);
      const isConvexCommand = isConvexBackendCommand(command);
      try {
        const logPath = `/tmp/bg-${i}.log`;
        const scriptPath = `/tmp/bg-cmd-${i}.sh`;
        const nextScriptPath = `${scriptPath}.${randomUUID()}`;
        await writeSandboxFile(
          sandbox,
          nextScriptPath,
          `${PREFER_OOM_KILL_LINE}\n${
            isConvexCommand ? buildConvexBackgroundScriptBody(command) : command
          }`,
        );
        const relaunch = [
          ...ownedBgPidLines(i),
          ...(args.onlyRestartDead
            ? [
                `state=$(awk '{print $3}' /proc/"$pid"/stat 2>/dev/null || echo Z)`,
                `if [ -n "$pid" ] && [ "$state" != Z ]; then rm -f ${nextScriptPath}; echo ${BG_ALIVE}; exit 0; fi`,
              ]
            : []),
          `if [ -n "$pid" ]; then kill -TERM -- -"$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true`,
          `for _ in 1 2 3 4; do kill -0 -- -"$pid" 2>/dev/null || kill -0 "$pid" 2>/dev/null || break; sleep 0.5; done`,
          `kill -KILL -- -"$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true; fi`,
          `rm -f /tmp/bg-${i}.pid`,
          ...(isConvexCommand
            ? [
                `stopping=0`,
                `pkill -TERM -f '[c]onvex-local-backend' 2>/dev/null && stopping=1 || true`,
                `pkill -TERM -f '[c]onvex dev' 2>/dev/null && stopping=1 || true`,
                `if [ "$stopping" = 1 ]; then sleep 1; fi`,
                `pkill -KILL -f '[c]onvex-local-backend' 2>/dev/null || true`,
                `pkill -KILL -f '[c]onvex dev' 2>/dev/null || true`,
              ]
            : []),
          `mv -f ${nextScriptPath} ${scriptPath}`,
          backgroundLaunchLine(i),
        ].join("\n");
        const outcome = await execHandle(
          sandbox,
          `(\nflock -w ${BG_LOCK_WAIT_SECONDS} 9 || { echo "another launch of this command still runs"; exit 1; }\n${relaunch}\n) 9>/tmp/bg-${i}.lock`,
          BG_LOCK_WAIT_SECONDS + 15,
        );
        if (outcome.trim() === BG_ALIVE) {
          console.log(
            `[sandbox] runBackgroundCommands: still alive, skip: ${shown}`,
          );
          continue;
        }
        console.log(
          `[sandbox] runBackgroundCommands: launched: ${shown} (log: ${logPath})`,
        );
        launched += 1;
        if (isConvexCommand) launchedConvex = true;
      } catch (e) {
        const verdict = await classifyBackgroundLaunchFailure(sandbox, e);
        if (
          verdict === "unresponsive" &&
          !args.onlyRestartDead &&
          !restartAttempted
        ) {
          restartAttempted = true;
          console.warn(
            `[sandbox] runBackgroundCommands: sandbox ${args.sandboxId} is unresponsive (${errorMessage(e, "exec failed")}); attempting stop+resume`,
          );
          try {
            await restartUnresponsiveSandbox(sandbox);
            await restoreRuntimeCredentials(ctx, sandbox, args.repoId);
            errors.length = 0;
            launched = 0;
            launchedConvex = false;
            i = -1;
            continue;
          } catch (restartError) {
            console.warn(
              `[sandbox] runBackgroundCommands: stop+resume failed for ${args.sandboxId}: ${errorMessage(restartError, "restart failed")}`,
            );
          }
        }
        const msg = errorMessage(e, "command failed");
        console.error(
          `[sandbox] runBackgroundCommands: failed to launch: ${shown}`,
          msg,
        );
        errors.push(`${shown}: ${msg}`);
        if (verdict !== "command-failed") {
          const remaining = commands.length - i - 1;
          if (remaining > 0) {
            errors.push(
              `${remaining} command(s) skipped: sandbox ${verdict === "unresponsive" ? "unresponsive" : "not running"}`,
            );
          }
          console.warn(
            `[sandbox] runBackgroundCommands: aborting launches on ${args.sandboxId} (${verdict}); ${remaining} command(s) skipped`,
          );
          break;
        }
      }
    }

    if (launchedConvex) {
      const sessionId = args.sessionId;
      if (!(await sandboxStillWanted(ctx, args.sandboxId, sessionId))) {
        console.log(
          `[sandbox] runBackgroundCommands: skipping Convex readiness watch, sandbox stopped ${args.sandboxId}`,
        );
      } else {
        await ctx.scheduler.runAfter(0, internal.sandbox.watchConvexReadiness, {
          sandboxId: args.sandboxId,
          repoId: args.repoId,
          ...(sessionId === undefined ? {} : { sessionId }),
        });
      }
    }

    return {
      ran: launched > 0 || !args.onlyRestartDead,
      commandCount: launched,
      errors,
    };
  },
});

const CONVEX_READY_POLL_INTERVAL_MS = 10_000;
const CONVEX_READY_TIMEOUT_MS = 360_000;

/**
 * False once Eva has stopped the VM: the session is no longer active or no
 * longer owns it, or (no session) every owner is stopping or closed. Any exec
 * after that resumes the stopped VM (Vercel SDK `withResume`) and bills it.
 */
export async function sandboxStillWanted(
  ctx: ActionCtx,
  sandboxId: string,
  sessionId: Id<"sessions"> | undefined,
): Promise<boolean> {
  if (sessionId === undefined) {
    const state = await ctx.runQuery(
      internal.sandboxIdlePause.getSandboxOwnerState,
      { sandboxId },
    );
    return state !== "stopping" && state !== "closed";
  }
  const session = await ctx.runQuery(internal.sessions.getInternal, {
    id: sessionId,
  });
  return (
    session !== null &&
    session.status === "active" &&
    session.sandboxId === sandboxId
  );
}

async function startupMayStillFixPush(
  ctx: ActionCtx,
  sessionId: Id<"sessions"> | undefined,
): Promise<boolean> {
  if (sessionId === undefined) return true;
  const session = await ctx.runQuery(internal.sessions.getInternal, {
    id: sessionId,
  });
  return (
    session === null ||
    session.previewOf !== undefined ||
    session.sandboxServicesPending === true
  );
}

export const watchConvexReadiness = internalAction({
  args: {
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
    sessionId: v.optional(v.id("sessions")),
  },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const commands: string[] | null = await ctx.runQuery(
      internal.repoSnapshots.getBackgroundCommands,
      { repoId: args.repoId },
    );
    const convexIndexes = (commands ?? [])
      .map((command, i) => (isConvexBackendCommand(command) ? i : -1))
      .filter((i) => i >= 0);
    if (convexIndexes.length === 0) return null;

    const sessionId = args.sessionId;
    if (!(await sandboxStillWanted(ctx, args.sandboxId, sessionId))) {
      console.log(
        `[sandbox] watchConvexReadiness: aborted, sandbox stopped ${args.sandboxId}`,
      );
      return null;
    }

    let sandbox: SandboxHandle;
    try {
      sandbox = await getSandboxHandle(ctx, args.repoId, args.sandboxId);
    } catch (e) {
      if (isSandboxGoneError(e)) {
        console.log(
          `[sandbox] watchConvexReadiness: sandbox gone, stopping (${args.sandboxId})`,
        );
        return null;
      }
      throw e;
    }
    const logPaths = convexIndexes.map((i) => `/tmp/bg-${i}.log`);
    const probeCmd = buildConvexReadinessProbe(logPaths);

    const startedAt = Date.now();
    let pushFailed = false;
    while (Date.now() - startedAt < CONVEX_READY_TIMEOUT_MS) {
      const [stillWanted, mayStillFixPush] = await Promise.all([
        sandboxStillWanted(ctx, args.sandboxId, sessionId),
        startupMayStillFixPush(ctx, sessionId),
      ]);
      if (!stillWanted) {
        console.log(
          `[sandbox] watchConvexReadiness: aborted, sandbox stopped ${args.sandboxId}`,
        );
        return null;
      }
      try {
        const result = (await execHandle(sandbox, probeCmd, 10)).trim();
        if (result === "ready") {
          console.log(
            `[sandbox] watchConvexReadiness: ready after ${Math.round((Date.now() - startedAt) / 1000)}s (${args.sandboxId})`,
          );
          return null;
        }
        if (result === "failed" && !mayStillFixPush) {
          pushFailed = true;
          break;
        }
      } catch (e) {
        if (isSandboxGoneError(e)) {
          console.log(
            `[sandbox] watchConvexReadiness: sandbox gone, stopping (${args.sandboxId})`,
          );
          return null;
        }
        console.log(
          `[sandbox] watchConvexReadiness: probe failed, retrying: ${errorMessage(e, "probe failed")}`,
        );
      }
      await sleep(CONVEX_READY_POLL_INTERVAL_MS);
    }

    if (!(await sandboxStillWanted(ctx, args.sandboxId, sessionId))) {
      console.log(
        `[sandbox] watchConvexReadiness: ${pushFailed ? "push failed" : "timed out"} after stop, not warning (${args.sandboxId})`,
      );
      return null;
    }

    let logTail = "";
    try {
      logTail = await execHandle(
        sandbox,
        logPaths
          .map((p) => `echo "== ${p} =="; tail -n 40 ${p} 2>/dev/null`)
          .join("; "),
        10,
      );
    } catch {
    }
    const reason = pushFailed
      ? "Convex functions failed to push. A later push can still succeed."
      : `Convex dev was not ready after ${Math.round(CONVEX_READY_TIMEOUT_MS / 60000)} minutes.`;
    const detail = `${reason}\n${redactSecrets(logTail)}`.slice(0, 4000);
    console.error(
      `[sandbox] watchConvexReadiness: ${pushFailed ? `push failed after ${Math.round((Date.now() - startedAt) / 1000)}s` : "timed out"} (${args.sandboxId}): ${detail}`,
    );
    if (sessionId !== undefined) {
      await ctx.runMutation(internal.sessions.sandboxStartupWarning, {
        sessionId,
        error: detail,
      });
    }
    return null;
  },
});

const previewUrlArgs = {
  sandboxId: v.string(),
  port: v.number(),
  checkReady: v.optional(v.boolean()),
  navigationSync: v.optional(v.boolean()),
  customTabPort: v.optional(v.number()),
  repoId: v.id("githubRepos"),
};

const previewUrlResult = v.object({
  url: v.string(),
  port: v.number(),
  ready: v.boolean(),
});

interface PreviewUrlRequest {
  sandboxId: string;
  port: number;
  checkReady?: boolean;
  navigationSync?: boolean;
  customTabPort?: number;
  repoId: Id<"githubRepos">;
}

async function buildPreviewUrl(
  ctx: ActionCtx,
  args: PreviewUrlRequest,
  subject: string,
  waitAfterWake = false,
  warm?: { origin?: string; warmOnly?: boolean; embedded?: boolean; onHit: () => void },
): Promise<{ url: string; port: number; ready: boolean }> {
  const customTabPort = args.customTabPort;
  if (customTabPort !== undefined) {
    const reserved =
      customTabPort === VERCEL_PREVIEW_PROXY_PORT ||
      customTabPort === DESKTOP_PORT ||
      customTabPort === EDITOR_PORT;
    if (
      !Number.isInteger(customTabPort) ||
      customTabPort <= 0 ||
      customTabPort > 65535 ||
      reserved
    ) {
      throw new Error(
        `Invalid custom tab port: ${customTabPort} (must be 1-65535 and not a reserved proxy port ${VERCEL_PREVIEW_PROXY_PORT}/${DESKTOP_PORT}/${EDITOR_PORT})`,
      );
    }
  }
  const responsePort = customTabPort ?? args.port;

  const upstreamPort =
    args.port === DESKTOP_PORT
      ? VERCEL_DESKTOP_INTERNAL_PORT
      : args.port === EDITOR_PORT
        ? VERCEL_EDITOR_INTERNAL_PORT
        : vercelAppListenPort(args.port);

  const fixedVercelProxyPort = previewProxyPort(args.port);
  const sign = () => signUserPreviewGrant(ctx, {
    sandboxId: args.sandboxId,
    port: fixedVercelProxyPort,
    sub: subject,
    repoId: args.repoId,
  });
  const appLink = warm && fixedVercelProxyPort === VERCEL_PREVIEW_PROXY_PORT;
  const cached = appLink && warm.origin;
  let earlyGrant: string | undefined;
  if (cached) {
    const [live, grant] = await Promise.all([
      verifyWarmPreview(cached, upstreamPort, previewSessionSecret(args.sandboxId, fixedVercelProxyPort)),
      sign(),
    ]);
    if (live) {
      const url = new URL(cached);
      url.searchParams.set(PREVIEW_GRANT_PARAM, grant);
      warm.onHit();
      return { url: url.toString(), port: responsePort, ready: true };
    }
    earlyGrant = grant;
  }
  if (warm?.warmOnly) return { ready: false, url: "", port: args.port };
  const servesApp = args.port !== DESKTOP_PORT && args.port !== EDITOR_PORT;
  const [handle, freshGrant, session] = await Promise.all([
    getSandboxHandle(ctx, args.repoId, args.sandboxId),
    warm && !args.checkReady && !earlyGrant ? sign() : earlyGrant,
    servesApp
      ? ctx.runQuery(internal.sessions.getBySandboxInternal, { sandboxId: args.sandboxId })
      : null,
  ]);
  if (session && !sessionSandboxProfile(sessionOwner(session)).runsServices) {
    throw new Error(
      "A project coordinator's sandbox never runs the app. Open the project preview instead.",
    );
  }

  let ready = true;
  if (args.checkReady) {
    const poll = await pollPreviewReadiness(
      {
        sandboxRunning: handle.state === "running",
        deferHealIfReady: warm?.embedded,
        customTabPort,
        port: args.port,
      },
      {
        claimHeal: () =>
          ctx.runMutation(internal.sandboxHeal.claim, {
            sandboxId: args.sandboxId,
          }),
        healBackgroundCommands: async () => {
          await ctx.runAction(internal.sandbox.runBackgroundCommands, {
            sandboxId: args.sandboxId,
            repoId: args.repoId,
            onlyRestartDead: true,
          });
        },
        probeReady: () =>
          probePreviewReady(handle, customTabPort ?? upstreamPort),
        scheduleRecovery: async () => {
          await ctx.scheduler.runAfter(
            0,
            internal.sandbox.ensureSessionPreviewServices,
            {
              sandboxId: args.sandboxId,
              repoId: args.repoId,
              expectedPort: upstreamPort,
            },
          );
        },
        onHealFailed: (e) =>
          console.warn(
            `[sandbox] preview background heal failed sandbox=${args.sandboxId}: ${errorMessage(e, "heal failed")}`,
          ),
      },
    );
    if (poll.kind === "sandbox-not-running") {
      return { url: "", port: responsePort, ready: false };
    }
    ready = poll.ready;
  }

  const previewPublicJwk = getPreviewGrantPublicJwk();
  const webAppUrl = tryGetEvaBaseUrl();
  if (!webAppUrl) throw new Error("Preview authentication requires WEB_APP_URL");
  const proxyTargetPort = upstreamPort;
  const proxyUsable =
    customTabPort === undefined ? ready : handle.state === "running";
  const ensureProxy = async () => {
    if (!proxyUsable) return;
    try {
      await ensurePreviewNavigationProxy(
        handle,
        proxyTargetPort,
        {
          publicKeyJwk: previewPublicJwk,
          sandboxId: args.sandboxId,
          repoId: args.repoId,
          webAppUrl,
          inject: args.navigationSync === true,
          authPort: fixedVercelProxyPort,
          sessionSecret: previewSessionSecret(
            args.sandboxId,
            fixedVercelProxyPort,
          ),
          ...previewActivityParams(args.sandboxId),
          commentsUiUrl: previewCommentsUiUrl(),
        },
        fixedVercelProxyPort,
        waitAfterWake,
      );
    } catch (e) {
      const proxyErrorMessage = errorMessage(e, "proxy startup failed");
      console.warn(
        `[sandbox] preview navigation proxy unavailable for sandbox=${args.sandboxId} port=${args.port}: ${proxyErrorMessage}`,
      );
      if (previewPublicJwk) {
        throw new Error(
          `Vercel preview proxy failed to start on port ${fixedVercelProxyPort}: ${proxyErrorMessage}`,
        );
      }
    }
  };

  const signedPreview = await handle.previewUrl(fixedVercelProxyPort, 86400);
  const [grant] = await Promise.all([
    previewPublicJwk && proxyUsable ? freshGrant ?? sign() : null,
    appLink && proxyUsable
      ? ctx.runMutation(internal.sandboxWake.rememberOrigin, {
          sandboxId: args.sandboxId,
          repoId: args.repoId,
          origin: new URL(signedPreview.url).origin,
        }).catch(() => console.warn("[preview-link] origin cache write failed"))
      : null,
    ensureProxy(),
    !args.checkReady && customTabPort === undefined && handle.state === "running"
      ? ctx.scheduler.runAfter(0, internal.sandbox.ensureSessionPreviewServices, {
          sandboxId: args.sandboxId,
          repoId: args.repoId,
          expectedPort: upstreamPort,
        })
      : null,
  ]);
  const parsedUrl = new URL(signedPreview.url);
  parsedUrl.protocol = "https:";
  if (waitAfterWake && !(await probePreviewReady(handle, upstreamPort))) {
    return { url: parsedUrl.origin, port: responsePort, ready: false };
  }
  if (grant) parsedUrl.searchParams.set(PREVIEW_GRANT_PARAM, grant);

  if (customTabPort !== undefined) {
    parsedUrl.pathname = `${PREVIEW_TAB_PREFIX}/${customTabPort}/`;
  }

  const url = parsedUrl.toString();
  return { url, port: responsePort, ready };
}

type PreviewEntry =
  | { mode: "iframe"; healDue: boolean; warmOnly?: boolean }
  | { mode: "active" | "wake" | "poll"; warmOnly?: boolean };

async function loadAppPreview(
  ctx: ActionCtx,
  args: Pick<PreviewUrlRequest, "sandboxId" | "repoId" | "port">,
  subject: string,
  entry: PreviewEntry,
  origin: string | undefined,
  started: number,
  resolved: number,
) {
  const { mode } = entry;
  const authorized = Date.now();
  let cacheHit = false;
  const result = await buildPreviewUrl(ctx, {
    ...args,
    checkReady: mode === "iframe" || mode === "poll",
    navigationSync: args.port !== DESKTOP_PORT && args.port !== EDITOR_PORT,
  }, subject, mode === "wake", {
    origin: mode === "active" || mode === "iframe" ? origin : undefined,
    embedded: mode === "iframe",
    warmOnly: entry.warmOnly,
    onHit: () => { cacheHit = true; },
  }).catch((error: Error) => {
    if (mode !== "active") throw error;
    console.warn("[preview-link] active handoff failed, rechecking session");
    return { ready: false, url: "", port: args.port };
  });
  if (entry.mode === "iframe" && result.ready && entry.healDue) {
    await ctx.runMutation(internal.sandboxHeal.claim, {
      sandboxId: args.sandboxId, scheduleForRepo: args.repoId,
    });
  }
  console.log(mode === "iframe" ? "[preview-iframe]" : "[preview-link]", {
    mode, cacheHit, ready: result.ready,
    resolveMs: resolved - started,
    wakeAndAccessMs: authorized - resolved,
    previewMs: Date.now() - authorized,
    totalMs: Date.now() - started,
  });
  return result;
}

export const openPreviewLink = action({
  args: {
    kind: previewWakeKindValidator,
    id: v.string(),
    port: v.optional(v.number()),
    poll: v.optional(v.boolean()),
    warmOnly: v.optional(v.boolean()),
  },
  returns: previewUrlResult,
  handler: async (ctx, { kind, id, port, poll, warmOnly }): Promise<Infer<typeof previewUrlResult>> => {
    const started = Date.now();
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    const readTarget = () => ctx.runQuery(api.sandboxWake.getWakeTarget, { kind, id });
    const initial = await readTarget();
    if (!initial) throw new Error("You cannot access this preview.");
    const resolved = Date.now();

    const prepare = async (target: NonNullable<typeof initial>, mode: "active" | "wake" | "poll") => {
      const { repoId, sandboxId } = target;
      if (!sandboxId) throw new Error("This chat has no sandbox to wake yet.");
      return loadAppPreview(ctx, {
        sandboxId, repoId, port: port ?? target.devPort ?? DEFAULT_PREVIEW_PORT,
      }, identity.subject, { mode, warmOnly }, target.previewOrigin, started, resolved);
    };

    if (warmOnly) {
      if (initial.status === "active" && initial.sandboxId && initial.previewOrigin)
        return prepare(initial, "active");
      return { ready: false, url: "", port: port ?? initial.devPort ?? DEFAULT_PREVIEW_PORT };
    }
    if (poll) return prepare(initial, "poll");
    if (initial.status === "active" && initial.sandboxId) {
      const preview = await prepare(initial, "active");
      if (preview.ready && preview.url) return preview;
    }
    await ctx.runAction(api.sandboxWake.ensureEntitySandboxActive, { kind, id });
    const current = await readTarget();
    if (!current) throw new Error("You cannot access this preview.");
    return prepare(current, "wake");
  },
});

export const getPreviewUrl = action({
  args: { ...previewUrlArgs, warmOnly: v.optional(v.boolean()) },
  returns: previewUrlResult,
  handler: async (ctx, args): Promise<Infer<typeof previewUrlResult>> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Not authenticated");
    }
    if (args.navigationSync && args.checkReady && args.customTabPort === undefined &&
        previewProxyPort(args.port) === VERCEL_PREVIEW_PROXY_PORT) {
      const started = Date.now();
      const access = await ctx.runQuery(api.sandboxWake.iframeAccess, {
        repoId: args.repoId, sandboxId: args.sandboxId,
      });
      return loadAppPreview(ctx, args, identity.subject, {
        mode: "iframe", healDue: access.healDue && !args.warmOnly, warmOnly: args.warmOnly,
      }, access.origin, started, Date.now());
    }
    if (args.warmOnly) return { ready: false, url: "", port: args.port };
    await assertActionSandboxAccess(ctx, args.repoId, args.sandboxId);
    return await buildPreviewUrl(ctx, args, identity.subject);
  },
});

export const stopPreviewProxy = action({
  args: {
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
    port: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    await assertActionSandboxAccess(ctx, args.repoId, args.sandboxId);
    const handle = await getSandboxHandle(ctx, args.repoId, args.sandboxId);
    if (handle.state !== "running") return null;
    await stopPreviewNavigationProxy(handle, previewProxyPort(args.port));
    return null;
  },
});

export const previewUrlForAuthorizedSandbox = internalAction({
  args: { ...previewUrlArgs, clerkUserId: v.string() },
  returns: previewUrlResult,
  handler: async (ctx, { clerkUserId, ...args }) =>
    await buildPreviewUrl(ctx, args, clerkUserId),
});

const MAX_SETUP_ELAPSED_MS = 8 * 60 * 1000;

function isSandboxSetupRetryable(message: string): boolean {
  return (
    isSandboxNetworkIssue(message) ||
    isTransientTransportError(message) ||
    message.toLowerCase().includes("sandbox command failed with exit code -1")
  );
}

export const createOrResumeSandbox = internalAction({
  args: {
    existingSandboxId: v.optional(v.string()),
    installationId: v.number(),
    repoOwner: v.string(),
    repoName: v.string(),
    ephemeral: v.optional(v.boolean()),
    repoId: v.id("githubRepos"),
    streamingEntityId: v.optional(v.string()),
    automationRunId: v.optional(v.id("automationRuns")),
  },
  returns: v.object({
    sandboxId: v.string(),
    resumeFellBack: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const completedSteps: ProgressStep[] = [];
    const emitProgress = async (label: string): Promise<void> => {
      if (!args.streamingEntityId) return;
      const steps: ProgressStep[] = [
        ...completedSteps,
        { type: "tool", label, status: "active" },
      ];
      await ctx.runMutation(internal.streaming.internalSet, {
        entityId: args.streamingEntityId,
        currentActivity: JSON.stringify(steps),
      });
      completedSteps.push({ type: "tool", label, status: "complete" });
    };

    const setupStartedAt = Date.now();
    console.log(
      `[sandbox] createOrResumeSandbox: resolving context for repo=${args.repoOwner}/${args.repoName} repoId=${args.repoId} ephemeral=${args.ephemeral ?? false}`,
    );
    const { client, sandboxEnvVars, snapshotName } =
      await resolveSandboxContext(ctx, args.repoId);
    const existingSandboxId = args.existingSandboxId;
    console.log(
      `[sandbox] createOrResumeSandbox: context resolved in ${Date.now() - setupStartedAt}ms — snapshot=${snapshotName ?? "none"}, existingSandbox=${existingSandboxId ?? "none"}`,
    );

    let sandbox: SandboxHandle | undefined;
    let resumeFellBack = false;
    let deleteSandboxOnFailure = false;
    let attempt = 1;
    const maxSetupAttempts = 3;
    while (true) {
      try {
        if (args.ephemeral) {
          const prepared = await createSandboxAndPrepareRepo(
            ctx,
            client,
            args.installationId,
            args.repoOwner,
            args.repoName,
            sandboxEnvVars,
            EPHEMERAL_LIFECYCLE,
            snapshotName,
            undefined,
            emitProgress,
            { mode: "none" },
          );
          sandbox = prepared.sandbox;
          deleteSandboxOnFailure = true;
          resumeFellBack = false;
        } else {
          const prepared = await getOrCreateSandbox(
            ctx,
            client,
            existingSandboxId,
            args.installationId,
            args.repoOwner,
            args.repoName,
            sandboxEnvVars,
            SESSION_LIFECYCLE,
            snapshotName,
            emitProgress,
            { mode: "none" },
          );
          sandbox = prepared.sandbox;
          deleteSandboxOnFailure = prepared.isNew;
          resumeFellBack = prepared.resumeFellBack;
        }

        break;
      } catch (error) {
        if (deleteSandboxOnFailure && sandbox) {
          console.warn(
            `[sandbox] createOrResumeSandbox: deleting failed sandbox ${sandbox.id}`,
          );
          await deleteSandboxAndCredentials(ctx, sandbox);
        }

        const message = errorMessage(error, "Sandbox setup failed");
        const elapsed = Date.now() - setupStartedAt;
        const retryable = isSandboxSetupRetryable(message);
        const withinTimeLimit = elapsed < MAX_SETUP_ELAPSED_MS;
        const shouldRetry = retryable && withinTimeLimit;

        console.warn(
          `[sandbox] createOrResumeSandbox: attempt ${attempt}/${maxSetupAttempts} failed after ${elapsed}ms — retryable=${retryable}, withinTimeLimit=${withinTimeLimit}, shouldRetry=${shouldRetry}: ${message}`,
        );

        if (!shouldRetry || attempt >= maxSetupAttempts) {
          console.error(
            `[sandbox] createOrResumeSandbox: giving up after ${attempt} attempt(s), total elapsed=${elapsed}ms: ${message}`,
          );
          throw error;
        }

        const delayMs =
          2500 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 1000);
        console.warn(
          `[sandbox] createOrResumeSandbox: retrying in ${delayMs}ms`,
        );
        await sleep(delayMs);
        completedSteps.length = 0;
        await emitProgress("Retrying sandbox setup...");
        attempt += 1;
        sandbox = undefined;
        deleteSandboxOnFailure = false;
      }
    }

    if (!sandbox) {
      throw new Error("Sandbox setup failed");
    }

    if (
      args.automationRunId !== undefined &&
      !(await ctx.runMutation(internal._automations.runs.claimRunSandbox, {
        runId: args.automationRunId,
        sandboxId: sandbox.id,
      }))
    ) {
      await deleteSandboxAndCredentials(ctx, sandbox);
      throw new Error("The automation run ended before its sandbox was ready");
    }

    const totalElapsed = Date.now() - setupStartedAt;
    console.log(
      `[sandbox] createOrResumeSandbox: success in ${totalElapsed}ms, sandboxId=${sandbox.id}, attempts=${attempt}`,
    );
    return {
      sandboxId: sandbox.id,
      resumeFellBack,
    };
  },
});

export const fetchBaseBranch = internalAction({
  args: {
    sandboxId: v.string(),
    installationId: v.number(),
    repoOwner: v.string(),
    repoName: v.string(),
    baseBranch: v.string(),
    repoId: v.id("githubRepos"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const sandbox = await getSandboxHandle(ctx, args.repoId, args.sandboxId);
    const result = await fetchOrigin(
      sandbox,
      args.repoOwner,
      args.repoName,
      args.baseBranch,
      {
        prune: false,
        timeoutSeconds: 120,
        retryAttempts: 2,
      },
    );
    if (!result.fetched) {
      console.warn(
        `[sandbox] fetchBaseBranch: remote ref ${args.baseBranch} is gone; continuing with local snapshot refs`,
      );
    }
    return null;
  },
});

export const checkoutBaseBranch = internalAction({
  args: {
    sandboxId: v.string(),
    baseBranch: v.string(),
    repoId: v.id("githubRepos"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const sandbox = await getSandboxHandle(ctx, args.repoId, args.sandboxId);
    await checkoutFetchedBaseBranch(sandbox, args.baseBranch);
    return null;
  },
});

export const setupSandboxBranch = internalAction({
  args: {
    sandboxId: v.string(),
    branchName: v.string(),
    baseBranch: v.string(),
    repoId: v.id("githubRepos"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const sandbox = await getSandboxHandle(ctx, args.repoId, args.sandboxId);
    await setupBranch(sandbox, args.branchName, args.baseBranch);
    return null;
  },
});

export const pushSandboxBranch = internalAction({
  args: {
    sandboxId: v.string(),
    installationId: v.number(),
    repoOwner: v.string(),
    repoName: v.string(),
    branchName: v.string(),
    repoId: v.id("githubRepos"),
  },
  returns: v.object({ pushed: v.boolean(), published: v.boolean() }),
  handler: async (
    ctx,
    args,
  ): Promise<{ pushed: boolean; published: boolean }> => {
    const sandbox = await getSandboxHandle(ctx, args.repoId, args.sandboxId);
    try {
      return await pushBranchToOrigin(
        sandbox,
        args.repoOwner,
        args.repoName,
        args.branchName,
        { timeoutSeconds: 90, retryAttempts: 3 },
      );
    } catch (error) {
      console.error(
        `[sandbox][execution] pushSandboxBranch failed sandbox=${args.sandboxId} repo=${args.repoOwner}/${args.repoName} branch=${args.branchName}: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw error;
    }
  },
});

export const readSandboxHead = internalAction({
  args: { sandboxId: v.string(), repoId: v.id("githubRepos") },
  returns: v.string(),
  handler: async (ctx, args): Promise<string> => {
    const sandbox = await getSandboxHandle(ctx, args.repoId, args.sandboxId);
    return (await execHandle(sandbox, "git rev-parse HEAD", 15)).trim();
  },
});

export const applyBranchPublishPolicy = internalAction({
  args: {
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
    userId: v.id("users"),
    branchName: v.string(),
    readOnly: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const [policy, sandbox] = await Promise.all([
        readBranchPublishPolicy(ctx, args),
        getSandboxHandle(ctx, args.repoId, args.sandboxId),
      ]);
      await writeBranchPublishPolicy(sandbox, policy);
    } catch (error) {
      console.error(
        `[sandbox][execution] applyBranchPublishPolicy failed sandbox=${args.sandboxId} branch=${args.branchName}: ${errorMessage(error, "unknown error")}`,
      );
    }
    return null;
  },
});

async function readBranchPublishPolicy(
  ctx: ActionCtx,
  args: { userId: Id<"users">; branchName: string; readOnly: boolean },
): Promise<BranchPublishPolicy> {
  if (args.readOnly) return { mode: "readOnly", chatBranch: args.branchName };
  const flags = await ctx.runQuery(internal.auth.getExperimentalFlagsInternal, {
    userId: args.userId,
  });
  return {
    mode: "publish",
    chatBranch: args.branchName,
    pinned: flags.manualSideBranchPublish === true,
  };
}

export const commitAndPushSandbox = action({
  args: { target: sandboxGitTargetValidator },
  returns: v.null(),
  handler: async (ctx, args) => {
    const target = await ctx.runQuery(
      internal.sandboxGit.getSandboxTargetInternal,
      { target: args.target },
    );
    if (target === null) throw new ConvexError("No sandbox for this chat");
    await assertActionSandboxAccess(ctx, target.repoId, target.sandboxId);
    const sandbox = await getSandboxHandle(ctx, target.repoId, target.sandboxId);
    let state: Awaited<ReturnType<typeof commitAndPushCheckedOutBranch>>;
    try {
      state = await commitAndPushCheckedOutBranch(
        sandbox,
        target.repoOwner,
        target.repoName,
      );
    } catch (error) {
      throw new ConvexError(errorMessage(error, "Couldn't push the branch"));
    }
    await ctx.runMutation(internal.sandboxGit.setSandboxGitStateInternal, {
      target: args.target,
      branch: state.branch,
      sync: state.sync,
    });
    return null;
  },
});

const pushLinkedRepoBranchResultValidator = v.object({
  sessionRepoId: v.id("sessionRepos"),
  pushed: v.boolean(),
  published: v.boolean(),
});

export const pushLinkedRepoBranches = internalAction({
  args: {
    sessionId: v.id("sessions"),
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
  },
  returns: v.array(pushLinkedRepoBranchResultValidator),
  handler: async (
    ctx,
    args,
  ): Promise<
    Array<{
      sessionRepoId: Id<"sessionRepos">;
      pushed: boolean;
      published: boolean;
    }>
  > => {
    const linkedRepos = await ctx.runQuery(
      internal.sessions.listLinkedReposInternal,
      { sessionId: args.sessionId },
    );
    if (linkedRepos.length === 0) return [];

    const sandbox = await getSandboxHandle(ctx, args.repoId, args.sandboxId);
    const results: Array<{
      sessionRepoId: Id<"sessionRepos">;
      pushed: boolean;
      published: boolean;
    }> = [];

    for (const row of linkedRepos) {
      try {
        const quotedPath = quote([row.path]);
        const dirExists = (
          await execHandle(
            sandbox,
            `test -d ${quotedPath} && echo yes || echo no`,
            10,
          )
        ).trim();
        if (dirExists !== "yes") {
          console.warn(
            `[sandbox][execution] pushLinkedRepoBranches: ${row.path} is missing on sandbox=${args.sandboxId}, skipping (sessionRepoId=${row._id})`,
          );
          results.push({
            sessionRepoId: row._id,
            pushed: false,
            published: false,
          });
          continue;
        }

        await execHandle(
          sandbox,
          `cd ${quotedPath} && git config --unset-all http.https://github.com/.extraheader 2>/dev/null; git remote set-url origin ${quote([`https://github.com/${row.owner}/${row.name}.git`])} && GIT_TERMINAL_PROMPT=0 git fetch --no-tags origin ${quote([row.baseBranch])}`,
          120,
        );
        const checkedOut = (
          await execHandle(sandbox, `cd ${quotedPath} && git branch --show-current`, 10)
        ).trim();
        if (checkedOut === row.branchName) {
          await commitWorkingTree(
            sandbox,
            quotedPath,
            "task: checkpoint uncommitted work at turn end",
          );
        }
        const rangeSpec = `origin/${row.baseBranch}..${row.branchName}`;
        const unpublishedCount = (
          await execHandle(
            sandbox,
            `cd ${quotedPath} && git rev-list --count ${quote([rangeSpec])}`,
            15,
          )
        ).trim();

        if (unpublishedCount === "0") {
          results.push({
            sessionRepoId: row._id,
            pushed: false,
            published: false,
          });
          continue;
        }

        const pushResult = await pushBranchToOrigin(
          sandbox,
          row.owner,
          row.name,
          row.branchName,
          { timeoutSeconds: 90, retryAttempts: 3, workspaceDir: row.path },
        );
        results.push({
          sessionRepoId: row._id,
          pushed: pushResult.pushed,
          published: pushResult.published,
        });
      } catch (error) {
        console.error(
          `[sandbox][execution] pushLinkedRepoBranches failed for sessionRepoId=${row._id} (${row.owner}/${row.name}): ${errorMessage(error, "push failed")}`,
        );
        results.push({
          sessionRepoId: row._id,
          pushed: false,
          published: false,
        });
      }
    }

    return results;
  },
});

type TraitEnvInput = {
  reasoningLevel?: Infer<typeof reasoningLevelValidator>;
  thinkingEnabled?: boolean;
  use1mContext?: boolean;
  fastMode?: boolean;
};

function buildDaemonOptsSig(
  normalizedModel: string,
  allowedTools: string | undefined,
  providerAccountId: string | undefined,
  providerAccountCredentialRevision: number | string | undefined,
  streamingEntityId: string,
  traits: TraitEnvInput,
  systemPrompt: string | undefined,
): string {
  const fastMode =
    traits.fastMode === undefined ? "" : traits.fastMode ? "1" : "0";
  const systemPromptSig = systemPrompt
    ? createHash("sha256").update(systemPrompt).digest("hex").slice(0, 12)
    : "";
  const reasoningLevel = launchReasoningLevel(
    normalizedModel,
    traits.reasoningLevel,
  );
  return `${normalizedModel}|${allowedTools ?? ""}|${reasoningLevel ?? ""}|${traits.thinkingEnabled === false ? "0" : ""}|${traits.use1mContext === true ? "1" : ""}|${fastMode}|${providerAccountId ?? ""}|${providerAccountCredentialRevision ?? ""}|${streamingEntityId}|${systemPromptSig}`;
}

function buildTraitEnvVars(
  normalizedModel: string,
  traits: TraitEnvInput,
): Record<string, string> {
  const env: Record<string, string> = {};
  const reasoningLevel = launchReasoningLevel(
    normalizedModel,
    traits.reasoningLevel,
  );
  if (reasoningLevel) {
    env.AI_REASONING_EFFORT = reasoningLevel;
  }
  if (traits.thinkingEnabled === false) {
    env.AI_THINKING_ENABLED = "0";
  }
  if (traits.use1mContext === true) {
    env.AI_CONTEXT_1M = "1";
  }
  if (traits.fastMode !== undefined) {
    env.AI_FAST_MODE = traits.fastMode ? "1" : "0";
  }
  return env;
}

type PrewarmEntityDaemonBaseParams = {
  sandboxId: string;
  repoId: Id<"githubRepos">;
  userId: Id<"users">;
  entityId: string;
  entityIdField: string;
  completionMutation: string;
  claimMutation: string;
  openSyntheticTurnMutation: string;
  completeSyntheticTurnMutation: string;
  updateBackgroundAgentsMutation: string;
  updateGoalMutation?: string;
  model?: string;
  reasoningLevel?: Infer<typeof reasoningLevelValidator>;
  thinkingEnabled?: boolean;
  use1mContext?: boolean;
  fastMode?: boolean;
  allowedTools?: string;
  providerAccountId?: Id<"userProviderAccounts">;
  credentialOwnerUserId?: Id<"users">;
  sessionPersistenceId?: Infer<typeof sessionPersistenceIdValidator>;
  streamingEntityId?: string;
  skipPrewarm?: boolean;
  ownerKind: SessionOwner["kind"];
};

type PrewarmEntityDaemonParams = PrewarmEntityDaemonBaseParams & {
  entityTable: "sessionChats";
};

async function runPrewarmEntityDaemon(
  ctx: ActionCtx,
  args: PrewarmEntityDaemonParams,
): Promise<{ prewarmed: boolean }> {
  const startedAt = Date.now();
  if (args.skipPrewarm === true) {
    return { prewarmed: false };
  }
  try {
    const sandbox = await getSandboxHandle(ctx, args.repoId, args.sandboxId);
    const classification = await sandbox.classifyForReconcile();
    if (classification !== "alive") {
      console.log(
        `[sandbox][execution] prewarmEntityDaemon: sandbox ${args.sandboxId} classify=${classification} — skipping prewarm entityId=${args.entityId}`,
      );
      if (classification === "dead") {
        await ctx.runMutation(
          internal.sandboxDaemon.reconcileStoppedSandboxStatus,
          {
            entityTable: args.entityTable,
            entityId: args.entityId,
            sandboxId: args.sandboxId,
          },
        );
      }
      return { prewarmed: false };
    }
    const entityIdStr = args.entityId;
    const streamingEntityId = args.streamingEntityId ?? entityIdStr;
    const fp = CALLBACK_SCRIPT_FINGERPRINT;
    const normalizedModel = normalizeAIModel(args.model);
    if (!usesChatDaemon(normalizedModel)) {
      console.log(
        `[sandbox][execution] prewarmEntityDaemon: skip one-shot provider entityId=${entityIdStr} model=${normalizedModel}`,
      );
      return { prewarmed: false };
    }
    const systemPrompt = sessionSystemPrompt(normalizedModel, args.ownerKind);
    const codexEnv = getAIModelProvider(normalizedModel) === "codex"
      ? await codexLaunchEnv(ctx, {
          repoId: args.repoId,
          ownerUserId: args.credentialOwnerUserId ?? args.userId,
          accountId: args.providerAccountId,
        })
      : undefined;
    const providerAccountCredentialRevision = args.providerAccountId
      ? await resolveProviderAccountCredentialRevision(
          ctx,
          args.providerAccountId,
          args.credentialOwnerUserId ?? args.userId,
          normalizedModel,
        )
      : undefined;
    const optsSig = buildDaemonOptsSig(
      normalizedModel,
      args.allowedTools,
      args.providerAccountId,
      codexEnv
        ? createHash("sha256").update(codexEnv.CODEX_AUTH_JSON ?? "").digest("hex")
        : providerAccountCredentialRevision,
      streamingEntityId,
      {
        reasoningLevel: args.reasoningLevel,
        thinkingEnabled: args.thinkingEnabled,
        use1mContext: args.use1mContext,
        fastMode: args.fastMode,
      },
      systemPrompt,
    );
    const probeAliveState = async (): Promise<string> => {
      const alive = await execHandle(
        sandbox,
        buildDaemonAliveCheckCmd(args.entityIdField, entityIdStr, fp, optsSig),
        10,
      );
      return alive.trim().split("\n").pop()?.trim() ?? "cold";
    };

    const withClaimPaused = async (
      decide: () => Promise<{ prewarmed: boolean } | null>,
    ): Promise<{ prewarmed: boolean } | null> => {
      const setPause = (paused: boolean) =>
        ctx.runMutation(internal.sandboxDaemon.setDaemonClaimPause, {
          entityTable: args.entityTable,
          entityId: entityIdStr,
          paused,
        });
      await setPause(true);
      try {
        return await decide();
      } finally {
        await setPause(false);
      }
    };

    const readTurnSnapshot = async (): Promise<
      DaemonTurnSnapshot & { pendingModel: string | undefined }
    > => {
      const snapshot = await ctx.runQuery(
        internal.sandboxDaemon.readDaemonEntitySnapshot,
        { entityTable: args.entityTable, entityId: entityIdStr },
      );
      return {
        pendingTurnStaged: snapshot.pendingTurn !== undefined,
        activeWorkflow: snapshot.activeWorkflow,
        syntheticTurnMessageId: snapshot.syntheticTurnMessageId,
        pendingModel: snapshot.pendingTurn?.model,
      };
    };

    const killDaemon = () =>
      execHandle(
        sandbox,
        buildKillEntityRunnerCmd(args.entityIdField, entityIdStr),
        10,
      );

    const isWarm = (aliveState: string): boolean => {
      if (aliveState !== "alive") return false;
      console.log(
        `[sandbox][execution] prewarmEntityDaemon: already warm entityId=${entityIdStr}`,
      );
      return true;
    };

    const settleIfReady = async (
      aliveState: string,
    ): Promise<{ prewarmed: boolean } | null> => {
      if (isWarm(aliveState)) return { prewarmed: false };
      if (aliveState === "stale") {
        console.log(
          `[sandbox][execution] prewarmEntityDaemon: stale callback script — uploading bundle entityId=${entityIdStr}`,
        );
        await uploadCallbackScriptBundle(sandbox);
        return await withClaimPaused(async () => {
          const snapshot = await readTurnSnapshot();
          if (shouldDeferDaemonRespawn(snapshot)) {
            console.log(
              `[sandbox][execution] prewarmEntityDaemon: stale callback script but mid-turn — deferring respawn entityId=${entityIdStr}`,
            );
            return { prewarmed: false };
          }
          await killDaemon();
          return null;
        });
      }
      return null;
    };

    const stopRequested = () =>
      ctx.runQuery(internal.sandboxDaemon.isEntitySandboxStopRequested, {
        entityTable: args.entityTable,
        entityId: entityIdStr,
      });
    const skipIfStopped = async (): Promise<boolean> => {
      if (!(await stopRequested())) return false;
      console.log(
        `[sandbox][execution] prewarmEntityDaemon: stop requested — skipping entityId=${entityIdStr} after ${Date.now() - startedAt}ms`,
      );
      return true;
    };

    if (isWarm(await probeAliveState())) return { prewarmed: false };

    const claimLease = () =>
      ctx.runMutation(internal.sandboxDaemon.claimDaemonLaunchLease, {
        entityId: entityIdStr,
      });
    let leaseId = await claimLease();
    if (leaseId === null) {
      console.log(
        `[sandbox][execution] prewarmEntityDaemon: launch lease held — waiting for in-flight launch entityId=${entityIdStr}`,
      );
      const waitDeadline = Date.now() + PREWARM_LAUNCH_LEASE_WAIT_MS;
      while (leaseId === null && Date.now() < waitDeadline) {
        await sleep(PREWARM_LAUNCH_LEASE_POLL_MS);
        if (await skipIfStopped()) return { prewarmed: false };
        if (isWarm(await probeAliveState())) return { prewarmed: false };
        leaseId = await claimLease();
      }
      if (leaseId === null) {
        console.log(
          `[sandbox][execution] prewarmEntityDaemon: launch lease held — giving up after ${Date.now() - startedAt}ms entityId=${entityIdStr}`,
        );
        return { prewarmed: false };
      }
    }
    try {
      const aliveState = await probeAliveState();
      const claimedReady = await settleIfReady(aliveState);
      if (claimedReady !== null) return claimedReady;
      if (aliveState === "optsmismatch") {
        const deferred = await withClaimPaused(async () => {
          const snapshot = await readTurnSnapshot();
          if (shouldDeferDaemonRespawn(snapshot)) {
            console.log(
              `[sandbox][execution] prewarmEntityDaemon: model/tools mismatch but mid-turn — deferring respawn entityId=${entityIdStr}`,
            );
            return { prewarmed: false };
          }
          const pendingModel = snapshot.pendingModel;
          if (
            pendingModel !== undefined &&
            normalizeAIModel(pendingModel) !== normalizedModel
          ) {
            console.log(
              `[sandbox][execution] prewarmEntityDaemon: pendingTurn targets different model — deferring respawn entityId=${entityIdStr} pending=${pendingModel} launch=${normalizedModel}`,
            );
            return { prewarmed: false };
          }
          const onDiskSig = await execHandle(
            sandbox,
            `cat ${JSON.stringify(entityDaemonPaths(args.entityIdField, entityIdStr).opts)} 2>/dev/null || true`,
            5,
          ).catch(() => "");
          console.log(
            `[sandbox][execution] prewarmEntityDaemon: model/tools changed — respawning entityId=${entityIdStr} have=${onDiskSig.trim()} want=${optsSig}`,
          );
          await killDaemon();
          return null;
        });
        if (deferred !== null) return deferred;
      }

      if (await skipIfStopped()) return { prewarmed: false };
      await ensureSandboxRunning(sandbox, {
        onStarted: () => restoreRuntimeCredentials(ctx, sandbox, args.repoId),
        timeoutSeconds: ARCHIVED_SANDBOX_READY_TIMEOUT_SECONDS,
        skipDocker: true,
      });

      const claudeSessionId =
        getAIModelProvider(normalizedModel) === "claude" &&
        args.sessionPersistenceId
          ? sessionClaudeUuid(args.sessionPersistenceId)
          : undefined;

      await signAndLaunchScript(
        ctx,
        sandbox,
        args.userId,
        "",
        args.completionMutation,
        args.entityIdField,
        entityIdStr,
        args.repoId,
        {
          model: normalizedModel,
          allowedTools: args.allowedTools,
          systemPrompt,
          claimMutation: args.claimMutation,
          openSyntheticTurnMutation: args.openSyntheticTurnMutation,
          completeSyntheticTurnMutation: args.completeSyntheticTurnMutation,
          updateBackgroundAgentsMutation: args.updateBackgroundAgentsMutation,
          updateGoalMutation: args.updateGoalMutation,
          extraEnvVars: {
            EVA_DAEMON_OPTS: optsSig,
            STREAMING_ENTITY_ID: streamingEntityId,
            ...buildTraitEnvVars(normalizedModel, {
              reasoningLevel: args.reasoningLevel,
              thinkingEnabled: args.thinkingEnabled,
              use1mContext: args.use1mContext,
              fastMode: args.fastMode,
            }),
          },
          claudeSessionId,
          providerAccountId: args.providerAccountId,
          credentialOwnerUserId: args.credentialOwnerUserId,
          enableMcp: true,
        },
      );
      console.log(
        `[sandbox][execution] prewarmEntityDaemon: launched in ${Date.now() - startedAt}ms entityId=${entityIdStr}`,
      );
      return { prewarmed: true };
    } finally {
      await ctx.runMutation(internal.sandboxDaemon.releaseDaemonLaunchLease, {
        leaseId,
      });
    }
  } catch (error) {
    console.log(
      `[sandbox][execution] prewarmEntityDaemon: skipped in ${Date.now() - startedAt}ms entityId=${args.entityId}: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { prewarmed: false };
  }
}

/**
 * Pushes the sandbox's hard session deadline out by `durationMs`. Vercel's
 * `timeout` is a hard per-session runtime cap — turns that outlive it are
 * killed mid-work with no snapshot (filesystem rolls back to the pre-turn
 * snapshot on the next resume). A durable turn's lease renewal schedules
 * this (`renewTurnLease`) for every turn, quick-task runs included. Best-effort: a failed extension must
 * never fail the turn, and it must not resume a stopped sandbox — the SDK's
 * extendTimeout auto-resumes, so it runs only on a VM reported running.
 */
export const extendSandboxDeadline = internalAction({
  args: {
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
    durationMs: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const sandbox = await getRunningSandboxHandle(
        ctx,
        args.repoId,
        args.sandboxId,
      );
      if (!sandbox) return null;
      await sandbox.extendTimeout(args.durationMs);
    } catch (error) {
      console.log(
        `[sandbox][execution] extendSandboxDeadline: skipped sandboxId=${args.sandboxId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    return null;
  },
});

const RECONCILE_SWEEP_MAX_ENTITIES = 50;

/**
 * Periodic truth-sync between eva's "active" sandbox statuses and the
 * provider. Vercel stops VMs on its own (hard session-timeout cap, platform
 * stops) and nothing notifies eva — the only other reconcile trigger is a
 * page-mount prewarm, so a session left open in a browser tab showed
 * "active" + a dead Preview indefinitely (session 55). Runs on a cron; flips
 * stale actives to closed via reconcileStoppedSandboxStatus so the UI offers
 * Start.
 *
 * Uses classifyForReconcile (not sandbox.state): after a hard timeout Vercel's
 * attached status throws and state maps to "starting", which is intentionally
 * transient for start/stop races — but left the sweep never flipping those
 * rows. classifyForReconcile falls back to listSessions so empty/terminal
 * sessions count as dead. Mid-turn VMs are "alive" (and deadline-extended).
 */
export const reconcileStaleActiveSandboxes = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const entities = await ctx.runQuery(
      internal.sandboxDaemon.listActiveSandboxEntities,
      {},
    );
    const batch = entities.slice(0, RECONCILE_SWEEP_MAX_ENTITIES);
    let flipped = 0;
    for (const entity of batch) {
      try {
        const sandbox = await getSandboxHandle(
          ctx,
          entity.repoId,
          entity.sandboxId,
        );
        const classification = await sandbox.classifyForReconcile();
        if (classification === "dead") {
          await ctx.runMutation(
            internal.sandboxDaemon.reconcileStoppedSandboxStatus,
            {
              entityTable: entity.entityTable,
              entityId: entity.entityId,
              sandboxId: entity.sandboxId,
            },
          );
          flipped++;
        }
      } catch (error) {
        console.log(
          `[sandbox][reconcile-sweep] skipped ${entity.entityTable} ${entity.entityId}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    if (entities.length > 0) {
      console.log(
        `[sandbox][reconcile-sweep] checked=${batch.length}/${entities.length} flipped=${flipped}`,
      );
    }
    return null;
  },
});

export const killEntityRunner = internalAction({
  args: {
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
    entityIdField: v.string(),
    entityId: v.string(),
    launchedBefore: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const sandbox = await getRunningSandboxHandle(
        ctx,
        args.repoId,
        args.sandboxId,
      );
      if (!sandbox) return null;
      await execHandle(
        sandbox,
        buildKillEntityRunnerCmd(
          args.entityIdField,
          args.entityId,
          args.launchedBefore,
        ),
        10,
      );
    } catch {
    }
    return null;
  },
});

export const prewarmSessionDaemon = internalAction({
  args: chatDaemonPrewarmArgsFields,
  returns: v.object({ prewarmed: v.boolean() }),
  handler: async (ctx, args): Promise<{ prewarmed: boolean }> => {
    console.log(
      `[sandbox][execution] prewarmSessionDaemon entered chatId=${args.chatId}`,
    );
    return prewarmSessionChatDaemon(ctx, args);
  },
});

export async function prewarmSessionChatDaemon(
  ctx: ActionCtx,
  args: ObjectType<typeof chatDaemonPrewarmArgsFields>,
): Promise<{ prewarmed: boolean }> {
  const context = await ctx.runQuery(internal.sessionChats.getInternal, {
    chatId: args.chatId,
  });
  const skipPrewarm =
    context === null || isSandboxClosingStatus(context.session.status);
  return runPrewarmEntityDaemon(ctx, {
    sandboxId: args.sandboxId,
    repoId: args.repoId,
    userId: args.userId,
    entityId: String(args.chatId),
    entityIdField: "chatId",
    completionMutation: "sessionWorkflow:handleCompletion",
    ...SESSION_DAEMON_MUTATIONS,
    model: args.model,
    reasoningLevel: args.reasoningLevel,
    thinkingEnabled: args.thinkingEnabled,
    use1mContext: args.use1mContext,
    fastMode: args.fastMode,
    allowedTools: args.allowedTools,
    providerAccountId: args.providerAccountId,
    credentialOwnerUserId: args.credentialOwnerUserId,
    sessionPersistenceId: args.sessionPersistenceId,
    skipPrewarm,
    ownerKind:
      context === null ? "standalone" : sessionOwner(context.session).kind,
    entityTable: "sessionChats",
  });
}

const launchArgs = {
  sandboxId: v.string(),
  entityId: v.string(),
  prompt: v.string(),
  userId: v.id("users"),
  completionMutation: v.string(),
  entityIdField: v.string(),
  model: v.optional(v.string()),
  reasoningLevel: v.optional(reasoningLevelValidator),
  thinkingEnabled: v.optional(v.boolean()),
  use1mContext: v.optional(v.boolean()),
  fastMode: v.optional(v.boolean()),
  allowedTools: v.optional(v.string()),
  systemPrompt: v.optional(v.string()),
  outputSchema: v.optional(v.string()),
  repoId: v.id("githubRepos"),
  streamingEntityId: v.optional(v.string()),
  runId: v.optional(v.string()),
  sessionPersistenceId: v.optional(sessionPersistenceIdValidator),
  providerAccountId: v.optional(v.id("userProviderAccounts")),
  credentialOwnerUserId: v.optional(v.id("users")),
  attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
  readOnly: v.optional(v.boolean()),
};

const launchArgsValidator = v.object({
  ...launchArgs,
  turnId: v.optional(v.id("turns")),
  turnLeaseGeneration: v.optional(v.number()),
});

async function launchAgentOnSandbox(
  ctx: ActionCtx,
  args: Infer<typeof launchArgsValidator>,
): Promise<void> {
  const launchStartedAt = Date.now();
  console.log(
    `[sandbox][execution] launchOnExistingSandbox started entityId=${args.entityId} sandboxId=${args.sandboxId} repoId=${args.repoId}`,
  );
  const sandbox = await getSandboxHandle(ctx, args.repoId, args.sandboxId);

  let prompt = args.prompt;
  if (args.attachmentStorageIds && args.attachmentStorageIds.length > 0) {
    const paths = await materializeAttachmentsToSandbox(
      ctx,
      sandbox,
      args.turnId ?? args.entityId,
      args.attachmentStorageIds,
    );
    prompt += buildAttachmentPromptNote(paths);
  }

  await execHandle(
    sandbox,
    buildKillEntityRunnerCmd(args.entityIdField, args.entityId),
    10,
  );
  console.log(
    `[sandbox][execution] cleaned prior runner in ${Date.now() - launchStartedAt}ms entityId=${args.entityId}`,
  );

  const extraEnvVars: Record<string, string> = {};
  if (args.streamingEntityId) {
    extraEnvVars.STREAMING_ENTITY_ID = args.streamingEntityId;
    const existing = await ctx.runQuery(internal.streaming.internalGet, {
      entityId: args.streamingEntityId,
    });
    if (existing) {
      extraEnvVars.PRIOR_STEPS = existing.currentActivity;
    }
  }
  if (args.runId) {
    extraEnvVars.RUN_ID = args.runId;
  }
  const readOnly = args.readOnly === true;
  if (readOnly) extraEnvVars.EVA_READ_ONLY_AGENT = "1";
  if (args.outputSchema) {
    extraEnvVars.AI_OUTPUT_SCHEMA = args.outputSchema;
  }
  if (args.turnId !== undefined && args.turnLeaseGeneration !== undefined) {
    extraEnvVars.TURN_ID = String(args.turnId);
    extraEnvVars.TURN_LEASE_GENERATION = String(args.turnLeaseGeneration);
  }
  const normalizedModel = normalizeAIModel(args.model);
  Object.assign(
    extraEnvVars,
    buildTraitEnvVars(normalizedModel, {
      reasoningLevel: args.reasoningLevel,
      thinkingEnabled: args.thinkingEnabled,
      use1mContext: args.use1mContext,
      fastMode: args.fastMode,
    }),
  );
  const claudeSessionId =
    getAIModelProvider(normalizedModel) === "claude" &&
    args.sessionPersistenceId
      ? sessionClaudeUuid(args.sessionPersistenceId)
      : undefined;

  await signAndLaunchScript(
    ctx,
    sandbox,
    args.userId,
    prompt,
    args.completionMutation,
    args.entityIdField,
    args.entityId,
    args.repoId,
    {
      model: normalizedModel,
      allowedTools: args.allowedTools,
      systemPrompt: args.systemPrompt,
      extraEnvVars:
        Object.keys(extraEnvVars).length > 0 ? extraEnvVars : undefined,
      claudeSessionId,
      providerAccountId: args.providerAccountId,
      credentialOwnerUserId: args.credentialOwnerUserId,
      enableMcp: !readOnly,
      readOnlyGit: readOnly,
    },
  );
  await measureServer(ctx, "agentLaunch", launchStartedAt);
  console.log(
    `[sandbox][execution] launchOnExistingSandbox finished in ${Date.now() - launchStartedAt}ms entityId=${args.entityId} sandboxId=${args.sandboxId}`,
  );
}

export const launchOnExistingSandbox = internalAction({
  args: launchArgsValidator.fields,
  returns: v.null(),
  handler: async (ctx, args) => {
    await launchAgentOnSandbox(ctx, args);
    return null;
  },
});

export const launchAgentTurn = internalAction({
  args: {
    ...launchArgs,
    turnEntityId: turnEntityIdValidator,
    turnSessionId: v.optional(v.id("sessions")),
    workflowId: v.string(),
  },
  returns: v.null(),
  handler: async (
    ctx,
    { turnEntityId, turnSessionId, workflowId, ...launch },
  ) => {
    const lease = await ctx.runMutation(internal.turns.openAgentTurnLease, {
      entityId: turnEntityId,
      sessionId: turnSessionId,
      streamingEntityId: launch.streamingEntityId ?? launch.entityId,
      model: launch.model,
      sandboxId: launch.sandboxId,
      repoId: launch.repoId,
      workflowId,
    });
    try {
      await launchAgentOnSandbox(ctx, {
        ...launch,
        turnId: lease.turnId,
        turnLeaseGeneration: lease.leaseGeneration,
      });
    } catch (error) {
      await ctx.runMutation(internal.turns.closeAgentTurn, {
        turnId: lease.turnId,
        error: "Agent launch failed",
      });
      throw error;
    }
    return null;
  },
});
