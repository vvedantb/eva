import { v, type Infer } from "convex/values";
import type { prWatchValidator } from "../validators";
import type { CiCompleted } from "../_automationEvents/events";
import {
  capLength,
  quoteFeedback,
  type FeedbackItem,
} from "../_automationEvents/messages";

export type PrWatch = Infer<typeof prWatchValidator>;

/** Why a watch ended by itself; the chat gets a record of it. */
export const prWatchEndValidator = v.union(
  v.literal("bot_limit"),
  v.literal("comment_limit"),
  v.literal("unreadable"),
);
export type PrWatchEnd = Infer<typeof prWatchEndValidator>;

/**
 * Comment-only wakes in a row before the watch ends. Check or conflict news
 * resets the count, so this only stops a reviewer loop, not a long review.
 */
export const PR_WATCH_COMMENT_WAKE_LIMIT = 10;
/**
 * Wakes with bot remarks before a person comments. A review bot that comments
 * on every push, and an agent that pushes a fix for each comment, would
 * otherwise wake each other for ever; passing checks do not reset this.
 */
export const PR_WATCH_BOT_WAKE_LIMIT = 5;
/** One check after a burst of webhooks (several check suites finish together). */
export const PR_WATCH_DEBOUNCE_MS = 60_000;
/** A PR GitHub cannot read for this long ends the watch. */
export const PR_WATCH_UNREADABLE_MS = 15 * 60_000;
/** Retry delay after a failed read or send. */
export const PR_WATCH_RETRY_MS = 2 * 60_000;
const LISTED_CHECKS = 10;

export interface WatchedCheck {
  name: string;
  state: "pending" | "passed" | "failed";
  conclusion: string | null;
  required: boolean;
  url: string | null;
}

export type Mergeability = "mergeable" | "conflicting" | "unknown";

/** The PR as GitHub reports it now. */
export interface PrSnapshot {
  headSha: string;
  checks: ReadonlyArray<WatchedCheck>;
  mergeability: Mergeability;
  remarks: ReadonlyArray<FeedbackItem>;
  remarksNewestAt: number | null;
}

export type PrWatchChange =
  | { kind: "checks_failed"; failed: ReadonlyArray<WatchedCheck> }
  | { kind: "checks_passed"; count: number; required: boolean }
  | { kind: "remarks"; remarks: ReadonlyArray<FeedbackItem> }
  | { kind: "conflicting" };

export interface PrWatchReport {
  changes: PrWatchChange[];
  next: PrWatch;
  ended: Extract<PrWatchEnd, "bot_limit" | "comment_limit"> | null;
}

/**
 * PRs a webhook may have changed for a watch: a new comment or review
 * (`parsePrCommentActivity`), or a check suite that completed, whatever its
 * conclusion. Commit statuses name branches, not PRs: see `noteHeadStatus`.
 */
export function prWatchUrls(
  commentPrUrl: string | null,
  ci: CiCompleted | null,
): string[] {
  const urls = new Set<string>();
  if (commentPrUrl !== null) urls.add(commentPrUrl);
  if (ci?.kind === "check_suite") {
    for (const prUrl of ci.prUrls) urls.add(prUrl);
  }
  return [...urls];
}

/** A new watch: only what happens from now on is reported. */
export function newPrWatch(now: number): PrWatch {
  return {
    startedAt: now,
    failedChecks: [],
    passed: false,
    conflicting: false,
    remarksThrough: now,
    commentWakes: 0,
    botWakes: 0,
  };
}

/**
 * Compares the PR with what the agent was last told. Each check is reported as
 * soon as it fails, so one slow check cannot hold the news back. "Passed" is
 * reported once the required checks all passed, or every check when none is
 * required. A new head commit starts the check record over. The first read
 * (no `headSha` yet) only records the baseline, plus any new comments.
 */
export function evaluatePrWatch(
  watch: PrWatch,
  snapshot: PrSnapshot,
): PrWatchReport {
  const changes: PrWatchChange[] = [];
  const headMoved = snapshot.headSha !== watch.headSha;

  let failedChecks = headMoved ? [] : watch.failedChecks;
  let passed = headMoved ? false : watch.passed;
  if (snapshot.checks.length > 0) {
    const failed = snapshot.checks.filter((check) => check.state === "failed");
    const newlyFailed = failed.filter(
      (check) => !failedChecks.includes(check.name),
    );
    if (newlyFailed.length > 0) {
      changes.push({ kind: "checks_failed", failed: newlyFailed });
    }
    failedChecks = failed.map((check) => check.name);

    const required = snapshot.checks.filter((check) => check.required);
    const gate = required.length > 0 ? required : snapshot.checks;
    const passedNow = gate.every((check) => check.state === "passed");
    if (passedNow && !passed) {
      changes.push({
        kind: "checks_passed",
        count: gate.length,
        required: required.length > 0,
      });
    }
    passed = passedNow;
  }

  if (snapshot.remarks.length > 0) {
    changes.push({ kind: "remarks", remarks: snapshot.remarks });
  }

  if (snapshot.mergeability === "conflicting" && !watch.conflicting) {
    changes.push({ kind: "conflicting" });
  }
  const reported =
    watch.headSha === undefined
      ? changes.filter((change) => change.kind === "remarks")
      : changes;
  const conflicting =
    snapshot.mergeability === "unknown"
      ? watch.conflicting
      : snapshot.mergeability === "conflicting";

  const commentsOnly =
    reported.length > 0 &&
    reported.every((change) => change.kind === "remarks");
  const progress = headMoved || (reported.length > 0 && !commentsOnly);
  const commentWakes =
    (progress ? 0 : watch.commentWakes) + (commentsOnly ? 1 : 0);
  const remarks = reported.flatMap((change) =>
    change.kind === "remarks" ? change.remarks : [],
  );
  const fromPerson = remarks.some((remark) => !remark.bot);
  const botWakes = fromPerson
    ? 0
    : (watch.botWakes ?? 0) + (remarks.length > 0 ? 1 : 0);

  return {
    changes: reported,
    next: {
      startedAt: watch.startedAt,
      headSha: snapshot.headSha,
      failedChecks,
      passed,
      conflicting,
      remarksThrough: Math.max(
        watch.remarksThrough,
        snapshot.remarksNewestAt ?? 0,
      ),
      commentWakes,
      botWakes,
    },
    ended:
      botWakes >= PR_WATCH_BOT_WAKE_LIMIT
        ? "bot_limit"
        : commentsOnly && commentWakes >= PR_WATCH_COMMENT_WAKE_LIMIT
          ? "comment_limit"
          : null,
  };
}

function checkLine(check: WatchedCheck): string {
  const how =
    check.conclusion === null || check.conclusion === "failure"
      ? ""
      : ` (${check.conclusion})`;
  const link = check.url === null ? "" : ` ([details](${check.url}))`;
  const name = check.name.replace(/\s+/g, " ").trim();
  return `  - ${name}${how}${link}`;
}

function changeLines(
  change: PrWatchChange,
  context: { baseBranch: string; commit: string },
): string[] {
  switch (change.kind) {
    case "checks_failed": {
      const lines = change.failed.slice(0, LISTED_CHECKS).map(checkLine);
      if (change.failed.length > LISTED_CHECKS) {
        lines.push(`  - and ${change.failed.length - LISTED_CHECKS} more`);
      }
      return [`- Checks failed${context.commit}:`, ...lines];
    }
    case "checks_passed": {
      const noun = change.count === 1 ? "check" : "checks";
      const which = change.required ? "required " : "";
      return [
        `- All ${change.count} ${which}${noun} passed${context.commit}.`,
      ];
    }
    case "remarks":
      return [
        `- ${change.remarks.length} new ${change.remarks.length === 1 ? "comment" : "comments"} (quoted below).`,
      ];
    case "conflicting":
      return [`- The branch now conflicts with \`${context.baseBranch}\`.`];
  }
}

const REMARK_TRIAGE = `Investigate each comment before you act. Reviewers can be wrong, and bots (\`[bot]\` authors) often are, so check every claim against the code.
- A confirmed bug, a broken behaviour or a failed check: fix it, push, and reply on the comment with what changed.
- A suggestion to build it another way, a matter of taste or scope, or a claim you cannot confirm: do not change the code. Ask the user in this chat, with your recommendation, and call \`notify_user\`.
- A wrong claim: reply on the comment with why.`;

function stopReason(end: PrWatchEnd): string {
  switch (end) {
    case "bot_limit":
      return `after ${PR_WATCH_BOT_WAKE_LIMIT} updates in a row with bot comments and none from a person`;
    case "comment_limit":
      return `after ${PR_WATCH_COMMENT_WAKE_LIMIT} comment-only updates in a row`;
    case "unreadable":
      return `because GitHub could not read it for ${PR_WATCH_UNREADABLE_MS / 60_000} minutes`;
  }
}

/** The chat's record that a watch ended by itself, for the user. */
export function prWatchEndedAlert(prNumber: number, end: PrWatchEnd): string {
  return `Eva stopped watching #${prNumber} ${stopReason(end)}. Turn it back on from the pull request menu.`;
}

/** The message that wakes the agent. */
export function buildPrWatchMessage(params: {
  prNumber: number;
  prUrl: string;
  baseBranch: string;
  headSha: string;
  report: PrWatchReport;
}): string {
  const { prNumber, prUrl, baseBranch, headSha, report } = params;
  const context = { baseBranch, commit: ` on \`${headSha.slice(0, 7)}\`` };
  const remarks = report.changes.flatMap((change) =>
    change.kind === "remarks" ? change.remarks : [],
  );
  const closing = report.ended
    ? `Eva stopped watching ${stopReason(report.ended)}. Call \`watch_pull_request\` to watch it again.`
    : "Eva keeps watching and wakes you on the next change, so end your turn when you are done. Call `unwatch_pull_request` when you no longer need updates.";
  return capLength(
    [
      [
        `**Update on #${prNumber}** (${prUrl}), which Eva is watching for you:`,
        ...report.changes.flatMap((change) => changeLines(change, context)),
      ].join("\n"),
      ...(remarks.length > 0
        ? [quoteFeedback(remarks), REMARK_TRIAGE]
        : []),
      closing,
    ].join("\n\n"),
  );
}
