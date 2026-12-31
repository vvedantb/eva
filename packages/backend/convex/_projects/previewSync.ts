"use node";

import { v, type Infer, type ObjectType } from "convex/values";
import { quote } from "shell-quote";
import { redactSecrets } from "@eva/shared/redactSecrets";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalAction, type ActionCtx } from "../_generated/server";
import type { SandboxHandle } from "../_sandbox/provider";
import {
  errorMessage,
  execHandle,
  getSandboxHandle,
  WORKSPACE_DIR,
  workspaceDirShell,
} from "../_sandbox_runtime/helpers";
import {
  CONVEX_READY_TIMEOUT_MS,
  waitForConvexReady,
} from "../_sandbox_runtime/convexReadiness";
import { sandboxStillWanted } from "../_sandbox_runtime/execution";
import { fetchBranchRefs } from "../_sandbox_runtime/git";
import { readBranchAppCommands } from "../_sandbox_runtime/startupMarker";
import { installPythonDependenciesBestEffort } from "../_sandbox_runtime/devServer";
import {
  installSnapshotDependenciesWithRetry,
  lockfileDrifted,
} from "../_sandbox_runtime/sessions";
import { previewConsoleSessionName } from "../_pty/consoleSessionName";
import { sleep } from "../_shared/async";
import { previewSyncArgs } from "./preview";

const DAEMON_FAIL_FAST_WAIT_MS = 30_000;

/** Convex stops an action after 10 minutes. The wait for `convex dev` ends before that, so its log still reaches the coordinator. */
export const CONVEX_WAIT_ENDS_AFTER_MS = 8 * 60_000;

const LOG_TAIL_LINES = 40;
const MAX_COMMAND_OUTPUT_CHARS = 20_000;

async function runningHandle(
  ctx: ActionCtx,
  repoId: Id<"githubRepos">,
  sandboxId: string,
): Promise<{ handle: SandboxHandle } | { vmState: string }> {
  const handle = await getSandboxHandle(ctx, repoId, sandboxId);
  return handle.state === "running" ? { handle } : { vmState: handle.state };
}

async function headCommit(handle: SandboxHandle): Promise<string> {
  return (
    await execHandle(handle, `cd ${workspaceDirShell()} && git rev-parse HEAD`, 15)
  ).trim();
}

const SYNCED_COMMIT_PATH = "/tmp/.eva-preview-synced-commit";

async function readSyncedCommit(handle: SandboxHandle): Promise<string | null> {
  const marker = (
    await execHandle(handle, `cat ${SYNCED_COMMIT_PATH} 2>/dev/null || true`, 5, "/")
  ).trim();
  return marker === "" ? null : marker;
}

async function writeSyncedCommit(handle: SandboxHandle, commit: string): Promise<void> {
  await execHandle(handle, `printf %s ${quote([commit])} > ${SYNCED_COMMIT_PATH}`, 5, "/");
}

const SYNC_COMMAND_TIMEOUT_SECONDS = 600;

async function runSyncCommands(
  handle: SandboxHandle,
  commands: string[],
): Promise<{ ran: number } | { failed: string }> {
  for (const [index, command] of commands.entries()) {
    const shown = redactSecrets(command);
    console.log(`[projectPreview] sync command: ${shown}`);
    try {
      await execHandle(handle, command, SYNC_COMMAND_TIMEOUT_SECONDS);
    } catch (error) {
      const skipped = commands.length - index - 1;
      return {
        failed: `Sync command failed: ${shown}\n${redactSecrets(errorMessage(error, "command failed"))}${skipped > 0 ? `\n${skipped} later sync command(s) did not run.` : ""}`,
      };
    }
  }
  return { ran: commands.length };
}

async function failedBackgroundCommands(handle: SandboxHandle): Promise<string> {
  const script = [
    "for f in /tmp/bg-*.pid; do",
    '  [ -e "$f" ] || continue',
    '  i=${f#/tmp/bg-}; i=${i%.pid}',
    '  pid=$(cat "$f" 2>/dev/null)',
    '  state=$(awk \'{print $3}\' /proc/"$pid"/stat 2>/dev/null || echo Z)',
    '  if [ -z "$pid" ] || [ "$state" = "Z" ]; then',
    '    code=$(cat /tmp/bg-$i.exit 2>/dev/null)',
    '    [ "$code" = 0 ] && continue',
    '    echo "== background command $i stopped (exit ${code:-unknown}) (/tmp/bg-$i.log) =="',
    `    tail -n ${LOG_TAIL_LINES} /tmp/bg-$i.log 2>/dev/null`,
    "  fi",
    "done",
    "true",
  ].join("\n");
  return redactSecrets((await execHandle(handle, script, 15, "/")).trim());
}

type SyncOutcome =
  | { kind: "ready"; commit: string }
  | { kind: "failed"; commit?: string; logTail: string };

type SyncArgs = ObjectType<typeof previewSyncArgs>;

async function syncPreview(
  ctx: ActionCtx,
  args: SyncArgs,
): Promise<SyncOutcome | null> {
  const startedAt = Date.now();
  const vm = await runningHandle(ctx, args.repoId, args.sandboxId);
  if ("vmState" in vm) {
    return {
      kind: "failed",
      logTail: `The preview VM is "${vm.vmState}", not running. Start it with start_project_preview.`,
    };
  }
  const { handle } = vm;
  const [repo, head, syncedMarker] = await Promise.all([
    ctx.runQuery(internal.githubRepos.getInternal, { id: args.repoId }),
    headCommit(handle),
    readSyncedCommit(handle),
  ]);
  if (!repo) return { kind: "failed", commit: head, logTail: "Repository not found." };
  const synced = syncedMarker ?? head;
  if (syncedMarker === null) await writeSyncedCommit(handle, head);
  let commit = head;

  const fetched = await fetchBranchRefs(handle, repo.owner, repo.name, [args.branch], {
    prune: false,
    timeoutSeconds: 120,
    retryAttempts: 1,
  });
  if (fetched.includes(args.branch)) {
    const checkout = await handle.exec(
      `git checkout -f -B ${quote([args.branch])} ${quote([`origin/${args.branch}`])} 2>&1`,
      { cwd: WORKSPACE_DIR, timeoutSeconds: 60 },
    );
    if (checkout.exitCode !== 0) {
      return {
        kind: "failed",
        commit,
        logTail: `git checkout of ${args.branch} failed:\n${redactSecrets(checkout.output)}`,
      };
    }
    commit = await headCommit(handle);
  } else {
    console.log(
      `[projectPreview] ${args.branch} is not on GitHub yet; the preview keeps ${head.slice(0, 12)}`,
    );
  }
  await ctx.runMutation(internal._projects.preview.notePreviewSyncCommit, {
    projectId: args.projectId,
    attempt: args.attempt,
    commit,
  });

  const moved = commit !== synced;
  if (moved) {
    const rootDir = repo.rootDirectory ?? "";
    const drift = await lockfileDrifted(handle, rootDir, synced);
    if (drift.node) await installSnapshotDependenciesWithRetry(handle, rootDir);
    if (drift.python) await installPythonDependenciesBestEffort(handle);
  }

  if (args.mode === "restart" || moved) {
    const current = await ctx.runQuery(
      internal._projects.preview.isCurrentPreviewSync,
      { projectId: args.projectId, attempt: args.attempt },
    );
    if (!current) return null;
    const config = moved
      ? await readBranchAppCommands(handle, repo.rootDirectory)
      : null;
    if (config?.kind === "invalid") {
      return {
        kind: "failed",
        commit,
        logTail: `The sync commands did not run, because the config is not valid. ${config.error}`,
      };
    }
    const syncCommands = config?.kind === "commands" ? config.sync : [];
    const launched = await ctx.runAction(internal.sandbox.runBackgroundCommands, {
      sandboxId: args.sandboxId,
      repoId: args.repoId,
      sessionId: args.sessionId,
    });
    if (launched.errors.length > 0) {
      return {
        kind: "failed",
        commit,
        logTail: `Background commands failed to launch:\n${launched.errors.join("\n")}`,
      };
    }
    if (syncCommands.length > 0) {
      if (launched.convexIndexes.length > 0) {
        const convex = await waitForConvexReady(
          handle,
          launched.convexIndexes,
          () => sandboxStillWanted(ctx, args.sandboxId, args.sessionId),
          {
            timeoutMs: Math.min(
              CONVEX_READY_TIMEOUT_MS,
              startedAt + CONVEX_WAIT_ENDS_AFTER_MS - Date.now(),
            ),
            stopOnMissingAuthEnv: true,
          },
        );
        if (convex.kind === "sandboxStopped" || convex.kind === "notReady") {
          const reason =
            convex.kind === "sandboxStopped"
              ? "The preview VM stopped during the sync. Start it with start_project_preview."
              : convex.detail;
          return {
            kind: "failed",
            commit,
            logTail: `The sync commands did not run.\n${reason}`,
          };
        }
      }
      const dataSync = await runSyncCommands(handle, syncCommands);
      if ("failed" in dataSync) {
        return { kind: "failed", commit, logTail: dataSync.failed };
      }
      console.log(
        `[projectPreview] ${synced.slice(0, 12)}..${commit.slice(0, 12)}: ran ${dataSync.ran} sync command(s)`,
      );
    }
    if (launched.ran) await sleep(DAEMON_FAIL_FAST_WAIT_MS);
  }

  const dead = await failedBackgroundCommands(handle);
  if (dead !== "") return { kind: "failed", commit, logTail: dead };
  await writeSyncedCommit(handle, commit);
  return { kind: "ready", commit };
}

/**
 * One preview sync (`requestProjectPreviewSync`), alone in the sandbox
 * (`beginPreviewSync`): fetch and check
 * out `origin/<branch>` (a branch not on GitHub yet keeps what the sandbox
 * runs). When the commit differs from the last healthy sync
 * (`SYNCED_COMMIT_PATH`, which survives a pause, so a preview that wakes on a
 * newer commit or follows a superseded or failed sync still catches up),
 * install changed dependencies, relaunch the background commands, wait until
 * a relaunched Convex backend has its new functions, then run
 * the app's `sync` commands from the branch's `.eva/config.json` (migrations
 * and upsert seeds, safe to run again; a failure, or a config
 * that does not parse, fails the sync). It never
 * runs the startup commands: they may reset the preview's data (a SQL seed).
 * `restart` relaunches even when nothing changed. After a launch it waits
 * `DAEMON_FAIL_FAST_WAIT_MS` and checks none stopped with a failure (a
 * one-shot command that exited 0 is fine). It never wakes a stopped VM.
 * The outcome lands on `projects.preview`.
 */
export const syncProjectPreview = internalAction({
  args: previewSyncArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    const leaseId: Id<"daemonLaunchLeases"> | null = await ctx.runMutation(
      internal._projects.preview.beginPreviewSync,
      args,
    );
    if (leaseId === null) return null;
    let outcome: SyncOutcome | null;
    try {
      outcome = await syncPreview(ctx, args);
    } catch (error) {
      outcome = {
        kind: "failed",
        logTail: redactSecrets(errorMessage(error, "The preview sync failed.")),
      };
    } finally {
      await ctx.runMutation(internal.sandboxDaemon.releaseDaemonLaunchLease, {
        leaseId,
      });
    }
    if (outcome === null) return null;
    console.log(
      `[projectPreview] sync project=${args.projectId} attempt=${args.attempt} mode=${args.mode}: ${outcome.kind}${outcome.commit ? ` ${outcome.commit.slice(0, 12)}` : ""}`,
    );
    await ctx.runMutation(internal._projects.preview.finishPreviewSync, {
      projectId: args.projectId,
      attempt: args.attempt,
      outcome,
    });
    return null;
  },
});

const vmArgs = { repoId: v.id("githubRepos"), sandboxId: v.string() };

const commandResultValidator = v.union(
  v.object({ running: v.literal(false), vmState: v.string() }),
  v.object({
    running: v.literal(true),
    exitCode: v.number(),
    output: v.string(),
    truncated: v.boolean(),
  }),
);

export const runPreviewCommand = internalAction({
  args: { ...vmArgs, command: v.string(), timeoutSeconds: v.number() },
  returns: commandResultValidator,
  handler: async (ctx, args): Promise<Infer<typeof commandResultValidator>> => {
    const vm = await runningHandle(ctx, args.repoId, args.sandboxId);
    if ("vmState" in vm) return { running: false, vmState: vm.vmState };
    const result = await vm.handle.exec(
      `bash -lc ${quote([args.command])} 2>&1`,
      { cwd: WORKSPACE_DIR, timeoutSeconds: args.timeoutSeconds },
    );
    const output = redactSecrets(result.output ?? "");
    const truncated = output.length > MAX_COMMAND_OUTPUT_CHARS;
    return {
      running: true,
      exitCode: result.exitCode,
      output: truncated ? output.slice(-MAX_COMMAND_OUTPUT_CHARS) : output,
      truncated,
    };
  },
});

const logsResultValidator = v.union(
  v.object({ running: v.literal(false), vmState: v.string() }),
  v.object({ running: v.literal(true), logs: v.string() }),
);

export const readPreviewLogs = internalAction({
  args: { ...vmArgs, ownerKey: v.string(), lines: v.number() },
  returns: logsResultValidator,
  handler: async (ctx, args): Promise<Infer<typeof logsResultValidator>> => {
    const vm = await runningHandle(ctx, args.repoId, args.sandboxId);
    if ("vmState" in vm) return { running: false, vmState: vm.vmState };
    const lines = Math.max(1, Math.floor(args.lines));
    const consoleSession = previewConsoleSessionName(args.ownerKey);
    const script = [
      "for f in /tmp/bg-*.log; do",
      '  [ -e "$f" ] || continue',
      '  echo "== $f =="',
      `  tail -n ${lines} "$f"`,
      "done",
      `if tmux has-session -t ${consoleSession} >/dev/null 2>&1; then`,
      '  echo "== Preview Console (dev server) =="',
      `  tmux capture-pane -p -J -S -${lines} -t ${consoleSession}`,
      "fi",
      "true",
    ].join("\n");
    const logs = await execHandle(vm.handle, script, 20, "/");
    return { running: true, logs: redactSecrets(logs.replace(/\s+$/, "")) };
  },
});
