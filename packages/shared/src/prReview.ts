import type { FunctionReturnType } from "convex/server";
import type { api } from "@eva/backend";
import { inCommentOrder, type CommentOrder } from "./commentOrder";

export type PrOverview = FunctionReturnType<
  typeof api.github.getPullRequestOverview
>;
export type PrCheck = PrOverview["checks"][number];
export type PrStack = NonNullable<PrOverview["stack"]>;
export type PrStackEntry = PrStack["entries"][number];

export type StatusTone = "success" | "failure" | "pending" | "neutral";

export const PR_LIST_STATES = ["open", "closed", "all"] as const;
export type PullRequestListState = (typeof PR_LIST_STATES)[number];

export function checkTone(check: PrCheck): StatusTone {
  if (check.status !== "completed") return "pending";
  if (check.conclusion === "success") return "success";
  if (
    check.conclusion === "failure" ||
    check.conclusion === "timed_out" ||
    check.conclusion === "cancelled" ||
    check.conclusion === "action_required"
  ) {
    return "failure";
  }
  return "neutral";
}

export function reviewStateMeta(state: string): {
  label: string;
  tone: StatusTone;
} {
  if (state === "APPROVED") return { label: "Approved", tone: "success" };
  if (state === "CHANGES_REQUESTED") {
    return { label: "Requested changes", tone: "failure" };
  }
  if (state === "DISMISSED") return { label: "Dismissed", tone: "neutral" };
  if (state === "PENDING") return { label: "Pending", tone: "pending" };
  return { label: "Commented", tone: "neutral" };
}

export type CheckCounts = Record<StatusTone, number> & { total: number };

export function countChecks(checks: readonly PrCheck[]): CheckCounts {
  const counts: CheckCounts = {
    success: 0,
    failure: 0,
    pending: 0,
    neutral: 0,
    total: checks.length,
  };
  for (const check of checks) {
    counts[checkTone(check)] += 1;
  }
  return counts;
}

export function checksOverallTone(counts: CheckCounts): StatusTone {
  if (counts.failure > 0) return "failure";
  if (counts.pending > 0) return "pending";
  if (counts.success > 0) return "success";
  return "neutral";
}

export function checksHeadline(counts: CheckCounts): string {
  if (counts.failure === 0 && counts.pending === 0 && counts.success > 0) {
    return "All checks have passed";
  }
  const parts = [
    counts.failure > 0 ? `${counts.failure} failing` : null,
    counts.pending > 0 ? `${counts.pending} in progress` : null,
    counts.success > 0 ? `${counts.success} passing` : null,
    counts.neutral > 0 ? `${counts.neutral} skipped` : null,
  ].filter((part) => part !== null);
  return parts.join(" · ");
}

export interface PrRemedy {
  action: string;
  sessionTitle: string;
  prompt: string;
}

type PrBlockerKind =
  | "draft"
  | "stack"
  | "checking"
  | "conflicts"
  | "unmergeable"
  | "protected"
  | "behind";

export interface PrBlocker {
  kind: PrBlockerKind;
  tone: StatusTone;
  label: string;
  headline: string;
  detail: string;
  remedy: PrRemedy | null;
}

/** GitHub says the branch conflicts with its base; `mergeable: null` is still being worked out. */
export function prHasConflicts(overview: {
  mergeable: boolean | null;
  mergeableState: string;
}): boolean {
  return overview.mergeable === false && overview.mergeableState === "dirty";
}

export const RESOLVE_CONFLICTS_CONFIRM = {
  title: "Resolve Conflicts",
  description:
    "This will start the agent to merge the latest base branch changes and resolve any conflicts. The task will remain in code review after completion.",
  confirmLabel: "Resolve Conflicts",
} as const;

/** GitHub sends no event when a PR starts to conflict, so the chip polls. */
export const CONFLICT_POLL_MS = 60_000;

export function mergeBlocker(overview: PrOverview): PrBlocker | null {
  if (overview.status !== "open") return null;

  if (overview.draft) {
    return {
      kind: "draft",
      tone: "neutral",
      label: "Draft",
      headline: "This pull request is still a draft",
      detail: "Mark the pull request ready for review to merge.",
      remedy: null,
    };
  }

  const stackReason = overview.stack
    ? stackBlockingReason(overview.stack)
    : null;
  if (stackReason !== null) {
    return {
      kind: "stack",
      tone: "failure",
      label: "Stack blocked",
      headline: "A pull request lower in the stack is not ready",
      detail: stackReason,
      remedy: null,
    };
  }

  if (overview.mergeable === null) {
    return {
      kind: "checking",
      tone: "pending",
      label: "Checking mergeability",
      headline: "Checking whether this can be merged",
      detail:
        "GitHub is still working out whether this can merge. Refresh in a moment.",
      remedy: null,
    };
  }

  if (overview.mergeable === false) {
    if (prHasConflicts(overview)) {
      return {
        kind: "conflicts",
        tone: "failure",
        label: "Merge conflicts",
        headline: "This branch has conflicts that must be resolved",
        detail: "There are conflicts with the base branch.",
        remedy: {
          action: "Resolve in a new session",
          sessionTitle: `Resolve conflicts on #${overview.number}`,
          prompt: `Rebase this branch onto \`${overview.baseRef}\` and resolve every merge conflict. Keep the intent of both sides where they disagree, run a typecheck, then push the branch.`,
        },
      };
    }
    return {
      kind: "unmergeable",
      tone: "failure",
      label: "Cannot merge",
      headline: "This branch cannot be merged yet",
      detail: `GitHub reports this branch as ${overview.mergeableState}.`,
      remedy: null,
    };
  }

  if (overview.mergeableState === "blocked") {
    return {
      kind: "protected",
      tone: "failure",
      label: "Merge blocked",
      headline: "Merging is blocked",
      detail:
        "Branch protection still has unmet requirements, so GitHub may reject the merge.",
      remedy: null,
    };
  }

  if (overview.mergeableState === "behind") {
    return {
      kind: "behind",
      tone: "pending",
      label: "Behind base",
      headline: "This branch is behind the base branch",
      detail:
        "The branch is behind the base branch and may need updating first.",
      remedy: {
        action: "Update in a new session",
        sessionTitle: `Update #${overview.number} from ${overview.baseRef}`,
        prompt: `Merge \`${overview.baseRef}\` into this branch to bring it up to date, run a typecheck, then push the branch.`,
      },
    };
  }

  return null;
}

export function headerBlocker(overview: PrOverview): PrBlocker | null {
  const blocker = mergeBlocker(overview);
  if (blocker === null) return null;
  if (blocker.kind === "draft" || blocker.kind === "checking") return null;
  return blocker;
}

export function canMergePr(overview: PrOverview): boolean {
  return (
    overview.status === "open" &&
    !overview.draft &&
    overview.mergeable === true &&
    mergeBlocker(overview)?.kind !== "stack"
  );
}

export type MergeMethod = "merge" | "squash" | "rebase";

export const MERGE_METHODS: ReadonlyArray<{
  value: MergeMethod;
  label: string;
}> = [
  { value: "squash", label: "Squash and merge" },
  { value: "merge", label: "Create a merge commit" },
  { value: "rebase", label: "Rebase and merge" },
];

export function stackMergeTargets(stack: PrStack): PrStackEntry[] {
  return stack.entries.filter(
    (entry) => entry.position <= stack.position && entry.status === "open",
  );
}

export function stackBlockingReason(stack: PrStack): string | null {
  for (const entry of stack.entries) {
    if (entry.position >= stack.position) break;
    if (entry.status === "closed") {
      return `#${entry.number} is closed without being merged.`;
    }
    if (entry.status !== "open") continue;
    if (entry.draft) return `#${entry.number} is still a draft.`;
    if (entry.mergeable === false) {
      return `#${entry.number} cannot be merged yet.`;
    }
  }
  return null;
}

export interface StackVerdict {
  tone: StatusTone;
  label: string;
}

export function stackVerdict(stack: PrStack): StackVerdict {
  const targets = stackMergeTargets(stack);
  if (targets.length === 0) {
    const openAbove = stack.entries.filter(
      (entry) => entry.status === "open",
    ).length;
    if (openAbove === 0) return { tone: "success", label: "Stack merged" };
    return {
      tone: "neutral",
      label: `Merged · ${openAbove} ${openAbove === 1 ? "PR" : "PRs"} above still open`,
    };
  }
  if (stackBlockingReason(stack) !== null) {
    return { tone: "failure", label: "Stack needs attention" };
  }
  if (targets.some((entry) => entry.mergeableState === "blocked")) {
    return { tone: "failure", label: "Merge blocked" };
  }
  if (targets.some((entry) => entry.mergeable === null)) {
    return { tone: "pending", label: "Merge status pending" };
  }
  if (targets.some((entry) => entry.mergeableState === "unstable")) {
    return { tone: "failure", label: "Mergeable with failing checks" };
  }
  return { tone: "success", label: "Ready to merge" };
}

export function mergeButtonLabel(overview: PrOverview): string {
  const count = overview.stack ? stackMergeTargets(overview.stack).length : 1;
  return count > 1 ? `Merge ${count} PRs` : "Merge";
}

/** The composer chip names what it merges; the review page's button sits on the PR already. */
export function mergeChipLabel(overview: PrOverview): string {
  const label = mergeButtonLabel(overview);
  return label === "Merge" ? "Merge PR" : label;
}

export function revertSessionRequest(overview: PrOverview): {
  title: string;
  message: string;
  baseBranch: string;
} {
  const sha = overview.mergeCommitSha;
  return {
    title: `Revert #${overview.number}`,
    message:
      sha === null
        ? `Revert the changes pull request #${overview.number} ("${overview.title}") merged into \`${overview.baseRef}\`. Open a pull request with the revert.`
        : `Revert merge commit \`${sha}\` (pull request #${overview.number}, "${overview.title}") on \`${overview.baseRef}\`. Use \`git revert -m 1 ${sha}\` if it is a merge commit, resolve any conflicts, then open a pull request with the revert.`,
    baseBranch: overview.baseRef,
  };
}

export function githubPrUrl(
  owner: string,
  repoName: string,
  prNumber: number,
): string {
  return `https://github.com/${owner}/${repoName}/pull/${prNumber}`;
}

export function prNumberFromGithubUrl(prUrl: string): number | undefined {
  const match = /\/pull\/(\d+)(?:\/|$|\?|#)/.exec(prUrl);
  if (match === null) return undefined;
  const n = Number(match[1]);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export interface GithubItemLink {
  kind: "pull" | "issue";
  owner: string;
  name: string;
  number: number;
}

export function parseGithubItemLink(href: string): GithubItemLink | null {
  if (!URL.canParse(href)) return null;
  const url = new URL(href);
  if (url.protocol !== "https:" || url.host !== "github.com") return null;
  const [owner, name, segment, digits] = url.pathname.split("/").slice(1);
  const kind =
    segment === "pull" ? "pull" : segment === "issues" ? "issue" : null;
  if (!owner || !name || kind === null || !digits || !/^\d+$/.test(digits)) {
    return null;
  }
  const number = Number(digits);
  return number > 0 ? { kind, owner, name, number } : null;
}

export type ReviewEvent = "COMMENT" | "APPROVE" | "REQUEST_CHANGES";

export const REVIEW_EVENT_OPTIONS: ReadonlyArray<{
  event: ReviewEvent;
  label: string;
  hint: string;
}> = [
  {
    event: "COMMENT",
    label: "Comment",
    hint: "Submit feedback without an explicit approval.",
  },
  {
    event: "APPROVE",
    label: "Approve",
    hint: "Submit feedback and approve merging.",
  },
  {
    event: "REQUEST_CHANGES",
    label: "Request changes",
    hint: "Submit feedback that must be addressed before merging.",
  },
];

/**
 * Whether a review can be sent. GitHub requires a summary on a
 * changes-requested review, and a plain comment review needs a summary or at
 * least one line comment; an approval may be empty.
 */
export function canSubmitReview(
  event: ReviewEvent,
  body: string,
  lineCommentCount: number,
): boolean {
  const hasBody = body.trim().length > 0;
  if (event === "REQUEST_CHANGES") return hasBody;
  return event === "APPROVE" || lineCommentCount > 0 || hasBody;
}

export function verdictSuccessTitle(state: string): string {
  if (state === "APPROVED") return "Pull request approved";
  if (state === "CHANGES_REQUESTED") return "Changes requested";
  return "Review posted";
}

export interface SummaryComment {
  readonly key: string;
  readonly authorLogin: string | null;
  readonly authorAvatarUrl: string | null;
  readonly action: string;
  readonly verdict: string | null;
  readonly at: string | null;
  readonly htmlUrl: string;
  readonly body: string;
  readonly path?: string;
  readonly line?: number | null;
  readonly isBot: boolean;
}

function isBotLogin(login: string | null): boolean {
  return login !== null && login.endsWith("[bot]");
}

function timestamp(value: string | null): number {
  if (value === null) return 0;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

export function buildSummaryComments(overview: PrOverview): SummaryComment[] {
  const comments = overview.comments.map(
    (comment): SummaryComment => ({
      key: `comment-${comment.kind}-${comment.id}`,
      authorLogin: comment.authorLogin,
      authorAvatarUrl: comment.authorAvatarUrl,
      action: comment.path ? "commented on" : "commented",
      verdict: null,
      at: comment.createdAt,
      htmlUrl: comment.htmlUrl,
      body: comment.body,
      path: comment.path,
      line: comment.line,
      isBot: isBotLogin(comment.authorLogin),
    }),
  );
  const reviews = overview.reviewEvents.flatMap((review): SummaryComment[] =>
    review.body.trim().length === 0
      ? []
      : [
          {
            key: `review-${review.id}`,
            authorLogin: review.authorLogin,
            authorAvatarUrl: review.authorAvatarUrl,
            action: "reviewed",
            verdict:
              review.state === "COMMENTED"
                ? null
                : reviewStateMeta(review.state).label,
            at: review.submittedAt,
            htmlUrl: review.htmlUrl,
            body: review.body,
            isBot: isBotLogin(review.authorLogin),
          },
        ],
  );
  return [...comments, ...reviews].sort(
    (a, b) => timestamp(a.at) - timestamp(b.at) || (a.key < b.key ? -1 : 1),
  );
}

export function splitSummaryComments(
  all: readonly SummaryComment[],
  order: CommentOrder,
): { people: SummaryComment[]; bots: SummaryComment[] } {
  const ordered = inCommentOrder([...all].reverse(), order);
  return {
    people: ordered.filter((comment) => !comment.isBot),
    bots: ordered.filter((comment) => comment.isBot),
  };
}

export function prReviewers(overview: PrOverview): Array<{
  login: string;
  avatarUrl: string | null;
  state: string;
}> {
  return [
    ...overview.reviews.map((review) => ({
      login: review.authorLogin,
      avatarUrl: review.authorAvatarUrl,
      state: review.state,
    })),
    ...overview.requestedReviewers.map((reviewer) => ({
      login: reviewer.login,
      avatarUrl: reviewer.avatarUrl,
      state: "REQUESTED",
    })),
  ];
}
