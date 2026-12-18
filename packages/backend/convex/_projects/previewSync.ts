"use node";

import { v, type Infer } from "convex/values";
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
import { fetchBranchRefs } from "../_sandbox_runtime/git";
import { runStartupCommandsDirect } from "../_sandbox_runtime/execution";
import { installPythonDependenciesBestEffort } from "../_sandbox_runtime/devServer";
import {
  installSnapshotDependenciesWithRetry,
  lockfileDrifted,
} from "../_sandbox_runtime/sessions";
import { previewConsoleSessionName } from "../_pty/consoleSessionName";
import { sleep } from "../_shared/async";
import { projectPreviewSyncModeValidator } from "../_validators/tableFields";

const DAEMON_FAIL_FAST_WAIT_MS = 30_000;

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

/**
 * The commit the preview last synced to with healthy services and an up to
 * date seed. It survives a pause, so a preview that wakes on a newer commit
 * (or after a superseded or failed sync) still relaunches and re-seeds.
 */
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

/**
 * Seed data, schemas and migrations, by the names repos commonly give them
 * (`seed.ts`, `data.sql`, `prisma/`, `app/migrations/`, `convex/schema.ts`).
 */
const DATA_PATH_PATTERN =
  /(^|\/)(seeds?|seeders?|migrations?|fixtures|prisma|supabase|drizzle)\/|(^|\/)[^/]*(seed|schema|migrat)[^/]*$|\.sql$/i;

/**
 * True when the commits since `from` touch seed, schema or migration files,
 * or when `from` is not in the history (it cannot tell, so it re-seeds).
 */
async function dataFilesChanged(handle: SandboxHandle, from: string): Promise<boolean> {
  const diff = await handle.exec(
    `git diff --name-only ${quote([from])} HEAD 2>&1`,
    { cwd: WORKSPACE_DIR, timeoutSeconds: 30 },
  );
  if (diff.exitCode !== 0) {
    console.warn(
      `[projectPreview] cannot diff from ${from.slice(0, 12)}; re-seeding: ${redactSecrets(diff.output).slice(0, 300)}`,
    );
    return true;
  }
  return diff.output.split("\n").some((path) => DATA_PATH_PATTERN.test(path.trim()));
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

type SyncArgs = {
  projectId: Id<"projects">;
  attempt: number;
  mode: Infer<typeof projectPreviewSyncModeValidator>;
  sessionId: Id<"sessions">;
  sandboxId: string;
  repoId: Id<"githubRepos">;
  branch: string;
};

async function syncPreview(
  ctx: ActionCtx,
  args: SyncArgs,
): Promise<SyncOutcome | null> {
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
  let commit = head;

  if (args.mode === "pull") {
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
  }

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
    if (moved) {
      const reseed = await dataFilesChanged(handle, synced);
      const seeded = await runStartupCommandsDirect(ctx, {
        sandboxId: args.sandboxId,
        repoId: args.repoId,
        force: reseed,
      });
      console.log(
        `[projectPreview] ${synced.slice(0, 12)}..${commit.slice(0, 12)}: data files ${reseed ? "changed" : "unchanged"}; startup commands ${seeded.ran ? `ran ${seeded.commandCount}` : "skipped"}`,
      );
      if (seeded.errors.length > 0) {
        return {
          kind: "failed",
          commit,
          logTail: `Startup commands (seed and migrations) failed:\n${seeded.errors.join("\n")}`,
        };
      }
    }
    if (launched.ran) await sleep(DAEMON_FAIL_FAST_WAIT_MS);
  }

  const dead = await failedBackgroundCommands(handle);
  if (dead !== "") return { kind: "failed", commit, logTail: dead };
  await writeSyncedCommit(handle, commit);
  return { kind: "ready", commit };
}

/**
 * One preview sync (`requestProjectPreviewSync`): on `pull`, fetch and check
 * out `origin/<branch>` (a branch not on GitHub yet keeps what the sandbox
 * runs). When the commit differs from the last healthy sync
 * (`SYNCED_COMMIT_PATH`), install changed dependencies, relaunch the
 * background commands, then run the startup commands (the repo's seed and
 * migration step): forced when the new commits touch seed, schema or
 * migration files (`DATA_PATH_PATTERN`), else only when the commands
 * themselves changed. `restart` relaunches as is. After a launch it waits
 * `DAEMON_FAIL_FAST_WAIT_MS` and checks none stopped with a failure (a
 * one-shot command that exited 0 is fine). It never wakes a stopped VM.
 * The outcome lands on `projects.preview`.
 */
export const syncProjectPreview = internalAction({
  args: {
    projectId: v.id("projects"),
    attempt: v.number(),
    mode: projectPreviewSyncModeValidator,
    sessionId: v.id("sessions"),
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
    branch: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    let outcome: SyncOutcome | null;
    try {
      outcome = await syncPreview(ctx, args);
    } catch (error) {
      outcome = {
        kind: "failed",
        logTail: redactSecrets(errorMessage(error, "The preview sync failed.")),
      };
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

/**
 * `run_project_preview_command`: one shell command in the preview, from the
 * repo root, in a login shell so it sees the same tools and env as the
 * background commands. It never wakes a stopped VM.
 */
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

/**
 * `get_project_preview_logs`: the tail of every background command's log
 * (`/tmp/bg-<index>.log`) and of the Preview Console the dev server runs in.
 */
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
