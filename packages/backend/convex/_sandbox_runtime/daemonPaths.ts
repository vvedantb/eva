export type DaemonPaths = {
  pid: string;
  entity: string;
  opts: string;
};

export function entityDaemonPaths(
  entityIdField: string,
  entityId: string,
): DaemonPaths {
  const suffix = `${entityIdField}-${entityId}`;
  return {
    pid: `/tmp/eva-daemon.${suffix}.pid`,
    entity: `/tmp/eva-daemon.${suffix}.entity`,
    opts: `/tmp/eva-daemon.${suffix}.opts`,
  };
}

/** The spawn lock that allows one callback runner per entity. */
export function runnerLockPath(entityIdField: string, entityId: string): string {
  return `/tmp/eva-runner.${entityIdField}-${entityId}.lock`;
}

export function runnerPidPath(entityIdField: string, entityId: string): string {
  return `/tmp/eva-runner.${entityIdField}-${entityId}.pid`;
}

function shellQuote(value: string): string {
  return JSON.stringify(value);
}

export const CALLBACK_RUNNER_PATH = "/tmp/run-design.mjs";

/**
 * Defines `eva_pid_live <pidfile>`: true only when the pidfile names a LIVE
 * CALLBACK RUNNER, not merely a live pid.
 *
 * `kill -0` alone is unsound here because every marker under /tmp outlives a
 * Vercel stop/resume while the VM itself reboots and pid allocation restarts
 * from 1. The startup workflow then hands the daemon's recorded pid to one of
 * the services it spawns, and the dead daemon reads back as warm forever:
 * session 238 recorded pid 1172 before the stop, and the resume allocated
 * 974-1189 to vite, the Convex backend and the executor. `prewarmEntityDaemon`
 * logged "already warm" 20+ times over 45 minutes, nothing ever claimed a turn,
 * and three prompts died as "Turn stalled".
 *
 * `/proc/<pid>/cmdline` settles it — both the runner pidfile (`$!` of
 * `nohup flock … node /tmp/run-design.mjs`) and the daemon pidfile (the node
 * process's own pid) name {@link CALLBACK_RUNNER_PATH} in their argv, and a
 * recycled pid never does. An unreadable procfs degrades to the old `kill -0`
 * verdict rather than guessing.
 */
export const DAEMON_PID_LIVE_FN =
  `eva_pid_live() { p="$(cat "$1" 2>/dev/null)"; [ -n "$p" ] || return 1; ` +
  `kill -0 "$p" 2>/dev/null || return 1; ` +
  `[ -r "/proc/$p/cmdline" ] || return 0; ` +
  `tr '\\0' '\\n' < "/proc/$p/cmdline" | grep -q 'run-design[.]mjs'; }`;

export const CALLBACK_LIVENESS_COMMAND = [
  DAEMON_PID_LIVE_FN,
  [
    "test ! -f /tmp/run-design.done",
    "eva_pid_live /tmp/run-design.pid",
    'pid="$(cat /tmp/run-design.pid)"',
    'state="$(ps -p "$pid" -o stat= 2>/dev/null | tr -d " ")"',
    'case "$state" in Z*) exit 1 ;; *) exit 0 ;; esac',
  ].join(" && "),
].join("; ");

export function buildDaemonAliveCheckCmd(
  entityIdField: string,
  entityId: string,
  fp: string,
  optsSig: string,
): string {
  const fpLit = shellQuote(fp);
  const optsLit = shellQuote(optsSig);
  const entityIdLit = shellQuote(entityId);
  const body =
    `if [ "$(cat /tmp/eva-callback-fp 2>/dev/null)" = ${fpLit} ]; then ` +
    `if [ "$(cat __OPTS__ 2>/dev/null)" = ${optsLit} ]; then echo alive; else echo optsmismatch; fi; ` +
    `else echo stale; fi`;

  const paths = entityDaemonPaths(entityIdField, entityId);
  const condition =
    `eva_pid_live ${shellQuote(paths.pid)} && ` +
    `[ "$(cat ${shellQuote(paths.entity)} 2>/dev/null)" = ${entityIdLit} ]`;
  const branchBody = body.replace("__OPTS__", paths.opts);
  return `${DAEMON_PID_LIVE_FN}; if ${condition}; then ${branchBody}; else echo cold; fi`;
}

/**
 * Stops the callback runner of ONE entity, warm daemon or one-shot, and waits
 * until its whole process tree is gone: any survivor keeps the inherited spawn
 * lock and fails the next launch. Never match by process name here, because a
 * person can run their own agent CLI in the sandbox terminal.
 *
 * `opencode serve` is left alone. It stays warm across turns, and the callback
 * asks it to stop the turn on SIGTERM.
 *
 * `launchedBefore` (epoch ms) spares a runner launched after the stop that
 * scheduled this command, so a late kill cannot hit the next turn.
 */
export function buildKillEntityRunnerCmd(
  entityIdField: string,
  entityId: string,
  launchedBefore?: number,
): string {
  const paths = entityDaemonPaths(entityIdField, entityId);
  const runnerPid = runnerPidPath(entityIdField, entityId);
  const parts = [
    DAEMON_PID_LIVE_FN,
    `tree() { echo "$1"; for c in $(pgrep -P "$1" 2>/dev/null); do tr '\\0' ' ' < "/proc/$c/cmdline" 2>/dev/null | grep -q 'opencode serve ' || tree "$c"; done; }`,
    `any_alive() { ps -o stat= -p "$(echo $1 | tr ' ' ',')" 2>/dev/null | grep -qv '^Z'; }`,
    `reap() { eva_pid_live "$1" || return 0; pids="$(tree "$(cat "$1")")"; kill -TERM $pids 2>/dev/null; for i in $(seq 1 15); do any_alive "$pids" || return 0; sleep 0.2; done; kill -KILL $pids 2>/dev/null; }`,
    `owns_lock() { tr '\\0' '\\n' < "/proc/$(cat "$1" 2>/dev/null)/cmdline" 2>/dev/null | grep -qxF "$2"; }`,
  ];
  if (launchedBefore !== undefined) {
    parts.push(
      `for f in ${shellQuote(runnerPid)} ${shellQuote(paths.pid)}; do [ "$(stat -c %Y "$f" 2>/dev/null || echo 0)" -gt ${Math.floor(launchedBefore / 1000)} ] && exit 0; done`,
    );
  }
  parts.push(
    `owns_lock ${shellQuote(runnerPid)} ${shellQuote(runnerLockPath(entityIdField, entityId))} && reap ${shellQuote(runnerPid)}`,
    `reap ${shellQuote(paths.pid)}`,
    `rm -f ${shellQuote(runnerPid)} ${shellQuote(paths.pid)} ${shellQuote(paths.opts)} ${shellQuote(paths.entity)}`,
    "true",
  );
  return parts.join("; ");
}

export type DaemonMutationEnv = {
  claimMutation: string;
  openSyntheticTurnMutation: string;
  completeSyntheticTurnMutation: string;
  updateBackgroundAgentsMutation: string;
  updateGoalMutation: string;
};

export const SESSION_DAEMON_MUTATIONS: DaemonMutationEnv = {
  claimMutation: "sessionWorkflow:claimPendingTurn",
  openSyntheticTurnMutation: "sessionWorkflow:openSyntheticTurn",
  completeSyntheticTurnMutation: "sessionWorkflow:completeSyntheticTurn",
  updateBackgroundAgentsMutation: "sessionWorkflow:updateBackgroundAgents",
  updateGoalMutation: "sessionWorkflow:updateGoal",
};
