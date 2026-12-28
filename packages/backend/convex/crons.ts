import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";
import { DIGEST_CRON } from "./_notifications/digestWindow";
import { IDLE_SWEEP_MINUTES } from "./sandboxIdlePause";

const crons = cronJobs();

crons.interval("expire performance samples", { hours: 1 }, internal.performanceMetrics.expire, {});

crons.interval("expire computer commands", { hours: 1 }, internal.computers.expireCommands, {});

crons.interval("close chats on offline computers", { minutes: 1 }, internal.computers.closeOfflineChats, {});

crons.interval("prepare repos on computers", { minutes: 1 }, internal.computerSnapshots.advance, {});

crons.cron(
  "daily notification digest",
  DIGEST_CRON,
  internal.notificationDigest.sendDailyDigests,
  {},
);

crons.cron(
  "3-day reminders for waiting mentions",
  "0 8 * * *",
  internal._notifications.reminders.remindWaiting,
  {},
);

crons.interval(
  "sandbox auto-stop sweep",
  { minutes: 15 },
  internal.sandboxAutoStop.run,
  {},
);

crons.interval(
  "sandbox idle pause sweep",
  { minutes: IDLE_SWEEP_MINUTES },
  internal.sandboxIdlePause.run,
  {},
);

crons.interval(
  "sandbox leak sweep",
  { minutes: 10 },
  internal.sandboxLeakSweep.run,
  {},
);

crons.cron(
  "repo skills github sync",
  "0 4 * * *",
  internal._repoSkills.sync.syncAllRepos,
  {},
);

crons.interval(
  "stale active sandbox reconcile",
  { minutes: 5 },
  internal.sandbox.reconcileStaleActiveSandboxes,
  {},
);

crons.interval(
  "session turn lease reconcile",
  { minutes: 1 },
  internal.turns.reconcile,
  {},
);

crons.interval(
  "github oauth state purge",
  { hours: 1 },
  internal._github.userTokens.purgeExpiredOauthStates,
  {},
);

crons.interval(
  "github webhook delivery purge",
  { hours: 1 },
  internal._github.webhookDeliveries.purgeExpired,
  {},
);

crons.interval(
  "connector oauth state purge",
  { hours: 1 },
  internal._connectors.tokens.purgeExpiredOauthStates,
  {},
);

crons.cron(
  "dead sandbox sweep",
  "0 3 * * 0",
  internal.sandboxCleanup.sweepDeadSandboxes,
  {},
);

crons.cron(
  "orphan snapshot purge",
  "30 3 * * 0",
  internal.snapshotActions.purgeOrphanSnapshotsScheduled,
  {},
);

crons.cron(
  "sandbox security audit",
  "15 5 * * *",
  internal.snapshotActions.auditSandboxSecurity,
  {},
);

crons.interval(
  "drop unused computer fields",
  { hours: 24 },
  internal.dataMigrations.dropUnusedComputerFields,
  {},
);

export default crons;
