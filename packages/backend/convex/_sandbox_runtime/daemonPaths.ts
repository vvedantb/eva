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

export function buildKillEntityDaemonCmd(
  entityIdField: string,
  entityId: string,
): string {
  const parts = [
    DAEMON_PID_LIVE_FN,
    `kill_tree() { kids="$(pgrep -P "$1" 2>/dev/null)"; kill -"$2" "$1" 2>/dev/null || true; for c in $kids; do kill_tree "$c" "$2"; done; }`,
    `reap() { eva_pid_live "$1" || return 0; pid="$(cat "$1" 2>/dev/null)"; kill_tree "$pid" TERM; for i in $(seq 1 15); do kill -0 "$pid" 2>/dev/null || return 0; sleep 0.2; done; kill_tree "$pid" KILL; }`,
  ];

  const paths = entityDaemonPaths(entityIdField, entityId);
  parts.push(
    `reap ${shellQuote(paths.pid)}`,
    `rm -f ${shellQuote(paths.pid)} ${shellQuote(paths.opts)} ${shellQuote(paths.entity)}`,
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
