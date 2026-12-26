import { v, type Infer } from "convex/values";
import { SILENT_REPLY } from "@eva/shared";
import type { prWatchValidator } from "../validators";
import type { CiCompleted } from "../_automationEvents/events";
import {
  capLength,
  quoteFeedback,
  type FeedbackItem,
} from "../_automationEvents/messages";

export type PrWatch = Infer<typeof prWatchValidator>;
export type PrCiState = NonNullable<PrWatch["ciState"]>;

export function prCiState(checks: ReadonlyArray<WatchedCheck>): PrCiState {
  if (checks.length === 0) return "none";
  if (checks.some((check) => check.state === "failed")) return "red";
  if (checks.some((check) => check.state === "pending")) return "pending";
  return "green";
}

/**
 * True when this check is the one that makes a PR ready for Eva's review: CI
 * just turned green, or a new PR still has no checks. An old PR that was
 * already green or never had CI does not start one.
 */
export function isPrReviewDue(
  before: PrWatch,
  next: PrWatch,
  ageMs: number,
): boolean {
  if (next.ciState === "green") return before.ciState !== "green";
  return (
    next.ciState === "none" &&
    ageMs >= PR_NO_CI_WAIT_MS &&
    ageMs < PR_NO_CI_MAX_AGE_MS
  );
}

export const prWatchEndValidator = v.union(
  v.literal("bot_limit"),
  v.literal("comment_limit"),
  v.literal("unreadable"),
);
export type PrWatchEnd = Infer<typeof prWatchEndValidator>;

export const PR_WATCH_COMMENT_WAKE_LIMIT = 10;
export const PR_WATCH_BOT_WAKE_LIMIT = 5;
export const PR_WATCH_DEBOUNCE_MS = 60_000;
export const PR_WATCH_UNREADABLE_MS = 15 * 60_000;
/** Past Convex's 10-minute action limit, so a check that died frees its claim. */
export const PR_WATCH_CLAIM_MS = 11 * 60_000;
export const PR_WATCH_RETRY_MS = 2 * 60_000;
/** How long a PR may show no checks before Eva takes the repo to have no CI. */
export const PR_NO_CI_WAIT_MS = 10 * 60_000;
const PR_NO_CI_MAX_AGE_MS = 24 * 60 * 60_000;
const LISTED_CHECKS = 10;

export interface WatchedCheck {
  name: string;
  state: "pending" | "passed" | "failed";
  conclusion: string | null;
  required: boolean;
  url: string | null;
}

export type Mergeability = "mergeable" | "conflicting" | "unknown";

export interface PrSnapshot {
  headSha: string;
  checks: ReadonlyArray<WatchedCheck>;
  mergeability: Mergeability;
  remarks: ReadonlyArray<FeedbackItem>;
  remarksNewestAt: number | null;
}

export type PrWatchChange =
  | { kind: "checks_failed"; failed: ReadonlyArray<WatchedCheck> }
  | { kind: "remarks"; remarks: ReadonlyArray<FeedbackItem> }
  | { kind: "conflicting" };

export interface PrWatchReport {
  changes: PrWatchChange[];
  next: PrWatch;
  ended: Extract<PrWatchEnd, "bot_limit" | "comment_limit"> | null;
}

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

export function newPrWatch(now: number): PrWatch {
  return {
    startedAt: now,
    failedChecks: [],
    conflicting: false,
    remarksThrough: now,
    commentWakes: 0,
    botWakes: 0,
  };
}

export function evaluatePrWatch(
  watch: PrWatch,
  snapshot: PrSnapshot,
): PrWatchReport {
  const changes: PrWatchChange[] = [];
  const headMoved = snapshot.headSha !== watch.headSha;

  const seenFailed = headMoved ? [] : watch.failedChecks;
  const failed = snapshot.checks.filter((check) => check.state === "failed");
  const newlyFailed = failed.filter(
    (check) => !seenFailed.includes(check.name),
  );
  if (newlyFailed.length > 0) {
    changes.push({ kind: "checks_failed", failed: newlyFailed });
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
      failedChecks:
        snapshot.checks.length > 0
          ? failed.map((check) => check.name)
          : seenFailed,
      ciState: prCiState(snapshot.checks),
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
- A wrong claim: reply on the comment with why.
- Nothing to act on (a review that finds nothing new, a status summary, a link-back): do not reply on GitHub.`;

/** Replaces the "fix it and push" steps of an automatic message, because nobody asked for that push. */
export const OWN_FOLDER_STEPS = `This chat works in the user's own folder. Unless the user already asked you to keep this PR up to date, do not edit, commit, push or merge for this update. Check each claim against the code, tell the user what is wrong and what you would change, and ask if you should do it.`;

export const SILENT_WHEN_NOTHING = `If nothing here needs the person (no fix pushed, no decision, no failure), reply with exactly ${SILENT_REPLY} and nothing else: the person then sees neither this update nor your reply.`;

export const SHORT_REPLY = `Otherwise reply in about 60 words, whatever your Role style: what you changed, then each decision the person must make as one numbered line with your recommendation. Do not restate the review, list points that need nothing, or describe your checks.`;

function stopReason(end: PrWatchEnd): string {
  switch (end) {
    case "bot_limit":
      return `after ${PR_WATCH_BOT_WAKE_LIMIT} bot-only updates`;
    case "comment_limit":
      return `after ${PR_WATCH_COMMENT_WAKE_LIMIT} comment-only updates`;
    case "unreadable":
      return `after ${PR_WATCH_UNREADABLE_MS / 60_000} minutes of failed GitHub reads`;
  }
}

export function prWatchEndedAlert(prNumber: number, end: PrWatchEnd): string {
  return `Eva stopped watching #${prNumber} ${stopReason(end)}. Turn it back on in the PR menu.`;
}

export function buildPrWatchMessage(params: {
  prNumber: number;
  prUrl: string;
  baseBranch: string;
  headSha: string;
  report: PrWatchReport;
  ownFolder?: boolean;
}): string {
  const { prNumber, prUrl, baseBranch, headSha, report, ownFolder } = params;
  const triage = ownFolder ? OWN_FOLDER_STEPS : REMARK_TRIAGE;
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
      ...(remarks.length > 0 ? [quoteFeedback(remarks)] : []),
      ...(remarks.length > 0 || ownFolder ? [triage] : []),
      `${SILENT_WHEN_NOTHING}\n${SHORT_REPLY}`,
      closing,
    ].join("\n\n"),
  );
}
