import { v, type Infer } from "convex/values";
import { z } from "zod";
import { isDeployPreviewBot } from "@eva/shared/deployBots";
import {
  DEFAULT_ISSUE_LABEL,
  type AutomationTrigger,
} from "./labels";

export {
  DEFAULT_ISSUE_LABEL,
  REPO_EVENT_LABELS,
  triggerHasEvent,
  type AutomationTrigger,
  type RepoEventKind,
} from "./labels";

const repoRef = { owner: v.string(), name: v.string() };

const alertFields = {
  kind: v.literal("production_alert"),
  source: v.literal("axiom"),
  monitorId: v.string(),
  title: v.string(),
  description: v.string(),
  body: v.string(),
  value: v.optional(v.number()),
  matchedEvent: v.optional(v.string()),
  group: v.optional(v.string()),
  queryStartTime: v.optional(v.string()),
  queryEndTime: v.optional(v.string()),
};

export const alertValidator = v.object(alertFields);

export const repoEventValidator = v.union(
  v.object({
    kind: v.literal("ci_failed"),
    ...repoRef,
    prUrl: v.string(),
    prNumber: v.number(),
    headSha: v.string(),
  }),
  v.object({
    kind: v.literal("pr_feedback"),
    ...repoRef,
    prUrl: v.string(),
    prNumber: v.number(),
  }),
  v.object({
    kind: v.literal("issue_labeled"),
    ...repoRef,
    label: v.string(),
    issueUrl: v.string(),
    issueNumber: v.number(),
    title: v.string(),
    body: v.string(),
  }),
  v.object({
    kind: v.union(
      v.literal("pr_opened"),
      v.literal("pr_merged"),
      v.literal("pr_updated"),
    ),
    ...repoRef,
    prUrl: v.string(),
    prNumber: v.number(),
    title: v.string(),
    headSha: v.string(),
    headBranch: v.optional(v.string()),
  }),
  v.object({
    kind: v.literal("mentioned"),
    ...repoRef,
    targetUrl: v.string(),
    number: v.number(),
    isPullRequest: v.boolean(),
    commentId: v.number(),
    commentUrl: v.string(),
    inReviewThread: v.boolean(),
    author: v.string(),
    body: v.string(),
    headSha: v.optional(v.string()),
    headBranch: v.optional(v.string()),
  }),
  v.object({ ...alertFields, ...repoRef }),
);

export type RepoEvent = Infer<typeof repoEventValidator>;
export type AlertEvent = Infer<typeof alertValidator>;

/**
 * A check suite passed on a PR. Not an automation trigger: it only resets the
 * CI auto-fix cap, once every check on the commit is green.
 */
export const ciPassedValidator = v.object({
  ...repoRef,
  prUrl: v.string(),
  prNumber: v.number(),
  headSha: v.string(),
});

export type CiPassed = Infer<typeof ciPassedValidator>;

/** Delay before a queued event runs, so a burst of webhooks lands as one run. */
export const EVENT_DEBOUNCE_MS: Record<RepoEvent["kind"], number> = {
  ci_failed: 90_000,
  pr_feedback: 60_000,
  issue_labeled: 0,
  pr_opened: 0,
  pr_merged: 0,
  pr_updated: 60_000,
  mentioned: 0,
  production_alert: 30_000,
};

/**
 * Repeat alerts from one monitor inside this window fold into the task the
 * first one made, so a noisy error opens one task, not fifty.
 */
export const ALERT_DEDUPE_WINDOW_MS = 60 * 60_000;

/** A preset run that has not finished by now is marked timed out. */
export const STALE_EVENT_RUN_MS = 15 * 60_000;
/** How often a `run` automation's event retries while the automation is busy. */
export const EVENT_RUN_RETRY_MS = 2 * 60_000;
/** A waiting `run` event gives up after this long, rather than queue forever. */
export const EVENT_RUN_MAX_WAIT_MS = 24 * 60 * 60_000;
/** Backstop for a waiting `run` event, just past its own give-up time. */
export const STALE_WAITING_RUN_MS = EVENT_RUN_MAX_WAIT_MS + 60 * 60_000;

/**
 * Dedupe key for a run. Webhooks sharing a key while a run is still queued
 * fold into that run instead of starting another.
 */
export function repoEventKey(event: RepoEvent): string {
  switch (event.kind) {
    case "ci_failed":
      return `${event.prUrl}@${event.headSha}`;
    case "issue_labeled":
      return event.issueUrl;
    case "pr_feedback":
    case "pr_opened":
    case "pr_merged":
    case "pr_updated":
      return event.prUrl;
    case "mentioned":
      return event.commentUrl;
    case "production_alert":
      return `${event.source}:${event.monitorId}`;
  }
}

/** The PR or issue an event is about; alerts have none. */
export function repoEventTargetUrl(event: RepoEvent): string | undefined {
  switch (event.kind) {
    case "issue_labeled":
      return event.issueUrl;
    case "mentioned":
      return event.targetUrl;
    case "production_alert":
      return undefined;
    default:
      return event.prUrl;
  }
}

export function triggerMatchesEvent(
  trigger: AutomationTrigger | undefined,
  event: RepoEvent,
): boolean {
  if (trigger === undefined || trigger.kind !== "event") return false;
  if (!trigger.events.includes(event.kind)) return false;
  if (event.kind !== "issue_labeled") return true;
  const wanted = (trigger.label ?? DEFAULT_ISSUE_LABEL).trim().toLowerCase();
  return wanted === event.label.trim().toLowerCase();
}

type HeadEvent = Extract<
  RepoEvent,
  { kind: "pr_opened" | "pr_merged" | "pr_updated" | "mentioned" }
>;

function isPrEvent(event: RepoEvent): event is HeadEvent {
  return (
    event.kind === "pr_opened" ||
    event.kind === "pr_merged" ||
    event.kind === "pr_updated" ||
    event.kind === "mentioned"
  );
}

/**
 * The commit an Eva check run goes on. Only PR open, push and merge events
 * have one; CI and review events belong to the presets, which post no check.
 */
export function prEventHeadSha(event: RepoEvent): string | undefined {
  return isPrEvent(event) ? event.headSha : undefined;
}

/** The open PR branch a run works on and pushes to, or none (see `headBranch`). */
export function prEventHeadBranch(event: RepoEvent): string | undefined {
  return isPrEvent(event) && event.kind !== "pr_merged"
    ? event.headBranch
    : undefined;
}

/**
 * The event with the newest head a queued run absorbed, so a burst of pushes
 * describes the last commit, not the first.
 */
export function withLatestHead(
  event: RepoEvent,
  headSha: string | undefined,
): RepoEvent {
  return isPrEvent(event) && headSha !== undefined
    ? { ...event, headSha }
    : event;
}

/** Plain-text event block appended to a `run` automation's prompt. */
export function describeRepoEvent(event: RepoEvent): string {
  const repo = `${event.owner}/${event.name}`;
  switch (event.kind) {
    case "ci_failed":
      return `CI failed on ${event.prUrl} (${repo}) at commit ${event.headSha}.`;
    case "pr_feedback":
      return `New review feedback on ${event.prUrl} (${repo}).`;
    case "issue_labeled":
      return `Issue ${event.issueUrl} was labelled "${event.label}".\nTitle: ${event.title}\n\n${event.body}`;
    case "pr_opened":
      return `PR opened: ${event.prUrl} — ${event.title}\nHead commit: ${event.headSha}`;
    case "pr_merged":
      return `PR merged: ${event.prUrl} — ${event.title}\nHead commit: ${event.headSha}`;
    case "pr_updated":
      return `PR updated: ${event.prUrl} — ${event.title}\nHead commit: ${event.headSha}`;
    case "mentioned":
      return describeMention(event);
    case "production_alert":
      return describeAlert(event);
  }
}

function describeMention(
  event: Extract<RepoEvent, { kind: "mentioned" }>,
): string {
  const where = event.isPullRequest ? "pull request" : "issue";
  const reply = event.inReviewThread
    ? `gh api repos/${event.owner}/${event.name}/pulls/${event.number}/comments/${event.commentId}/replies -f body=...`
    : `gh ${event.isPullRequest ? "pr" : "issue"} comment ${event.number} --repo ${event.owner}/${event.name} --body ...`;
  return [
    `@${event.author} mentioned you in a comment on ${where} ${event.targetUrl}.`,
    `Comment: ${event.commentUrl}`,
    event.headSha === undefined ? null : `Head commit: ${event.headSha}`,
    "```text",
    event.body.replaceAll("```", "` ` `"),
    "```",
    `Reply in that thread with: ${reply}`,
  ]
    .filter((line) => line !== null)
    .join("\n");
}

/**
 * The alert as the agent reads it. Every field comes from outside Eva, so it
 * sits in a fenced block the prompt tells the agent to treat as data. Fences
 * inside the payload are broken up so it cannot close the block early.
 */
export function describeAlert(
  event: Extract<RepoEvent, { kind: "production_alert" }>,
): string {
  const lines = [
    `Monitor: ${event.title} (${event.monitorId})`,
    event.description.trim() === "" ? null : `Description: ${event.description}`,
    `Alert: ${event.body}`,
    event.value === undefined ? null : `Value: ${event.value}`,
    event.group === undefined ? null : `Group: ${event.group}`,
    event.queryStartTime === undefined || event.queryEndTime === undefined
      ? null
      : `Window: ${event.queryStartTime} to ${event.queryEndTime}`,
    event.matchedEvent === undefined
      ? null
      : `Matched event:\n${event.matchedEvent}`,
  ].filter((line) => line !== null);
  return [
    `An Axiom monitor alerted for ${event.owner}/${event.name}.`,
    "```text",
    lines.join("\n").replaceAll("```", "` ` `"),
    "```",
  ].join("\n");
}

const repositorySchema = z.object({
  name: z.string(),
  owner: z.object({ login: z.string() }),
});

const senderSchema = z
  .object({
    type: z.string().nullable().catch(null),
    login: z.string().nullable().catch(null),
  })
  .nullable()
  .catch(null);

/**
 * Only people with write access may put text in front of the agent. Anyone
 * can comment on a public repo's PR, so this is the prompt-injection gate.
 */
export const TRUSTED_ASSOCIATIONS = new Set([
  "OWNER",
  "MEMBER",
  "COLLABORATOR",
]);

const checkSuiteSchema = z.object({
  action: z.string(),
  check_suite: z.object({
    conclusion: z.string().nullable().catch(null),
    head_sha: z.string(),
    pull_requests: z.array(z.object({ number: z.number() })).catch([]),
  }),
  repository: repositorySchema,
});

const issuesSchema = z.object({
  action: z.string(),
  label: z.object({ name: z.string() }).nullable().catch(null),
  issue: z.object({
    number: z.number(),
    html_url: z.string(),
    title: z.string(),
    body: z.string().nullable().catch(null),
    pull_request: z.object({ url: z.string() }).nullable().optional(),
  }),
  repository: repositorySchema,
  sender: senderSchema,
});

const mentionCommentFields = {
  author_association: z.string(),
  id: z.number().optional(),
  html_url: z.string().optional(),
  body: z.string().nullable().optional(),
  user: z.object({ login: z.string() }).nullable().optional(),
};

const issueCommentSchema = z.object({
  action: z.string(),
  issue: z.object({
    number: z.number(),
    html_url: z.string().optional(),
    pull_request: z.object({ html_url: z.string() }).nullable().catch(null),
  }),
  comment: z.object(mentionCommentFields),
  repository: repositorySchema,
  sender: senderSchema,
});

const reviewSchema = z.object({
  action: z.string(),
  review: z.object({
    state: z.string(),
    author_association: z.string(),
  }),
  pull_request: z.object({ number: z.number(), html_url: z.string() }),
  repository: repositorySchema,
  sender: senderSchema,
});

const reviewCommentSchema = z.object({
  action: z.string(),
  comment: z.object(mentionCommentFields),
  pull_request: z.object({
    number: z.number(),
    html_url: z.string(),
    head: z
      .object({
        sha: z.string(),
        ref: z.string(),
        repo: z.object({ full_name: z.string() }).nullable().catch(null),
      })
      .optional(),
  }),
  repository: repositorySchema,
  sender: senderSchema,
});

type MentionComment = z.infer<z.ZodObject<typeof mentionCommentFields>>;

function mentionsHandle(body: string, handle: string): boolean {
  const escaped = handle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\w-])@${escaped}(?![\\w-])`, "i").test(body);
}

function mentionEvent(
  comment: MentionComment,
  handle: string | undefined,
  target: {
    owner: string;
    name: string;
    targetUrl: string;
    number: number;
    isPullRequest: boolean;
    inReviewThread: boolean;
    headSha?: string;
    headBranch?: string;
  },
): RepoEvent[] {
  const body = comment.body ?? "";
  if (
    handle === undefined ||
    comment.id === undefined ||
    comment.html_url === undefined ||
    !mentionsHandle(body, handle)
  ) {
    return [];
  }
  return [
    {
      kind: "mentioned",
      ...target,
      commentId: comment.id,
      commentUrl: comment.html_url,
      author: comment.user?.login ?? "someone",
      body,
    },
  ];
}

const pullRequestSchema = z.object({
  action: z.string(),
  pull_request: z.object({
    number: z.number(),
    html_url: z.string(),
    title: z.string(),
    merged: z.boolean().nullable().catch(null),
    head: z.object({
      sha: z.string(),
      ref: z.string(),
      repo: z.object({ full_name: z.string() }).nullable().catch(null),
    }),
  }),
  repository: repositorySchema,
  sender: senderSchema,
});

/** Passing check suites on PRs, for `parseRepoEvents`' CI-reset sibling. */
export function parseCiPassed(githubEvent: string, body: string): CiPassed[] {
  if (githubEvent !== "check_suite") return [];
  try {
    const parsed = checkSuiteSchema.safeParse(JSON.parse(body));
    if (!parsed.success || parsed.data.action !== "completed") return [];
    const { check_suite: suite, repository } = parsed.data;
    if (suite.conclusion !== "success") return [];
    const owner = repository.owner.login;
    const name = repository.name;
    return suite.pull_requests.map((pr) => ({
      owner,
      name,
      prUrl: pullUrl(owner, name, pr.number),
      prNumber: pr.number,
      headSha: suite.head_sha,
    }));
  } catch {
    return [];
  }
}

const commitStatusSchema = z.object({
  sha: z.string(),
  state: z.string(),
  branches: z
    .array(z.object({ name: z.string(), commit: z.object({ sha: z.string() }) }))
    .catch([]),
  repository: repositorySchema,
});

/**
 * CI finished on a commit, whatever the outcome. Not an automation trigger:
 * only the agent's PR watch reads it, since the last check to finish may end
 * cancelled, skipped or as a commit status (Vercel and the like).
 */
export type CiCompleted =
  | { kind: "check_suite"; prUrls: string[] }
  | { kind: "status"; owner: string; name: string; branches: string[] };

export function parseCiCompleted(
  githubEvent: string,
  body: string,
): CiCompleted | null {
  try {
    if (githubEvent === "check_suite") {
      const parsed = checkSuiteSchema.safeParse(JSON.parse(body));
      if (!parsed.success || parsed.data.action !== "completed") return null;
      const { check_suite: suite, repository } = parsed.data;
      const owner = repository.owner.login;
      const name = repository.name;
      return {
        kind: "check_suite",
        prUrls: suite.pull_requests.map((pr) => pullUrl(owner, name, pr.number)),
      };
    }
    if (githubEvent === "status") {
      const parsed = commitStatusSchema.safeParse(JSON.parse(body));
      if (!parsed.success || parsed.data.state === "pending") return null;
      const { sha, branches, repository } = parsed.data;
      return {
        kind: "status",
        owner: repository.owner.login,
        name: repository.name,
        branches: branches
          .filter((branch) => branch.commit.sha === sha)
          .map((branch) => branch.name),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function isBot(sender: z.infer<typeof senderSchema>): boolean {
  return sender?.type === "Bot";
}

function pullUrl(owner: string, name: string, prNumber: number): string {
  return `https://github.com/${owner}/${name}/pull/${prNumber}`;
}

/**
 * The PR a new comment or review landed on, for the agent's PR watch. Unlike
 * `parseRepoEvents`, bots count here: the watch reads the PR and decides which
 * remarks to report (`collectFeedback` with `bots`). Untrusted people and
 * deploy-preview bots (`isDeployPreviewBot`) do not.
 */
export function parsePrCommentActivity(
  githubEvent: string,
  body: string,
): string | null {
  try {
    const counts = (
      sender: z.infer<typeof senderSchema>,
      association: string,
    ) =>
      isBot(sender)
        ? !isDeployPreviewBot(sender?.login)
        : TRUSTED_ASSOCIATIONS.has(association);
    if (githubEvent === "issue_comment") {
      const parsed = issueCommentSchema.safeParse(JSON.parse(body));
      if (!parsed.success || parsed.data.action !== "created") return null;
      const { issue, comment, sender } = parsed.data;
      return issue.pull_request !== null &&
        counts(sender, comment.author_association)
        ? issue.pull_request.html_url
        : null;
    }
    if (githubEvent === "pull_request_review") {
      const parsed = reviewSchema.safeParse(JSON.parse(body));
      if (!parsed.success || parsed.data.action !== "submitted") return null;
      const { review, pull_request: pr, sender } = parsed.data;
      return counts(sender, review.author_association) ? pr.html_url : null;
    }
    if (githubEvent === "pull_request_review_comment") {
      const parsed = reviewCommentSchema.safeParse(JSON.parse(body));
      if (!parsed.success || parsed.data.action !== "created") return null;
      const { comment, pull_request: pr, sender } = parsed.data;
      return counts(sender, comment.author_association) ? pr.html_url : null;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Maps one GitHub webhook to zero or more repo events. Unknown events, bad
 * payloads, bot senders and untrusted commenters all map to `[]`.
 */
export function parseRepoEvents(
  githubEvent: string,
  body: string,
  mentionHandle?: string,
): RepoEvent[] {
  try {
    return parseRepoEventsOrThrow(githubEvent, body, mentionHandle);
  } catch {
    return [];
  }
}

function parseRepoEventsOrThrow(
  githubEvent: string,
  body: string,
  mentionHandle: string | undefined,
): RepoEvent[] {
  switch (githubEvent) {
    case "check_suite": {
      const parsed = checkSuiteSchema.safeParse(JSON.parse(body));
      if (!parsed.success || parsed.data.action !== "completed") return [];
      const { check_suite: suite, repository } = parsed.data;
      if (suite.conclusion !== "failure" && suite.conclusion !== "timed_out") {
        return [];
      }
      const owner = repository.owner.login;
      const name = repository.name;
      return suite.pull_requests.map((pr) => ({
        kind: "ci_failed",
        owner,
        name,
        prUrl: pullUrl(owner, name, pr.number),
        prNumber: pr.number,
        headSha: suite.head_sha,
      }));
    }
    case "issues": {
      const parsed = issuesSchema.safeParse(JSON.parse(body));
      if (!parsed.success) return [];
      const { action, label, issue, repository, sender } = parsed.data;
      if (action !== "labeled" || label === null || isBot(sender)) return [];
      if (issue.pull_request != null) return [];
      return [
        {
          kind: "issue_labeled",
          owner: repository.owner.login,
          name: repository.name,
          label: label.name,
          issueUrl: issue.html_url,
          issueNumber: issue.number,
          title: issue.title,
          body: issue.body ?? "",
        },
      ];
    }
    case "issue_comment": {
      const parsed = issueCommentSchema.safeParse(JSON.parse(body));
      if (!parsed.success) return [];
      const { action, issue, comment, repository, sender } = parsed.data;
      if (action !== "created" || isBot(sender)) return [];
      if (!TRUSTED_ASSOCIATIONS.has(comment.author_association)) return [];
      const owner = repository.owner.login;
      const name = repository.name;
      const pr = issue.pull_request;
      const targetUrl = pr?.html_url ?? issue.html_url;
      const mention =
        targetUrl === undefined
          ? []
          : mentionEvent(comment, mentionHandle, {
              owner,
              name,
              targetUrl,
              number: issue.number,
              isPullRequest: pr !== null,
              inReviewThread: false,
            });
      if (pr === null) return mention;
      return [
        {
          kind: "pr_feedback",
          owner,
          name,
          prUrl: pr.html_url,
          prNumber: issue.number,
        },
        ...mention,
      ];
    }
    case "pull_request_review": {
      const parsed = reviewSchema.safeParse(JSON.parse(body));
      if (!parsed.success) return [];
      const {
        action,
        review,
        pull_request: pr,
        repository,
        sender,
      } = parsed.data;
      if (action !== "submitted" || isBot(sender)) return [];
      if (review.state.toLowerCase() === "approved") return [];
      if (!TRUSTED_ASSOCIATIONS.has(review.author_association)) return [];
      return [
        {
          kind: "pr_feedback",
          owner: repository.owner.login,
          name: repository.name,
          prUrl: pr.html_url,
          prNumber: pr.number,
        },
      ];
    }
    case "pull_request_review_comment": {
      const parsed = reviewCommentSchema.safeParse(JSON.parse(body));
      if (!parsed.success) return [];
      const {
        action,
        comment,
        pull_request: pr,
        repository,
        sender,
      } = parsed.data;
      if (action !== "created" || isBot(sender)) return [];
      if (!TRUSTED_ASSOCIATIONS.has(comment.author_association)) return [];
      const owner = repository.owner.login;
      const name = repository.name;
      const sameRepo =
        pr.head?.repo?.full_name.toLowerCase() ===
        `${owner}/${name}`.toLowerCase();
      return [
        {
          kind: "pr_feedback",
          owner,
          name,
          prUrl: pr.html_url,
          prNumber: pr.number,
        },
        ...mentionEvent(comment, mentionHandle, {
          owner,
          name,
          targetUrl: pr.html_url,
          number: pr.number,
          isPullRequest: true,
          inReviewThread: true,
          headSha: pr.head?.sha,
          headBranch: sameRepo ? pr.head?.ref : undefined,
        }),
      ];
    }
    case "pull_request": {
      const parsed = pullRequestSchema.safeParse(JSON.parse(body));
      if (!parsed.success) return [];
      const { action, pull_request: pr, repository } = parsed.data;
      const base = {
        owner: repository.owner.login,
        name: repository.name,
        prUrl: pr.html_url,
        prNumber: pr.number,
        title: pr.title,
        headSha: pr.head.sha,
        headBranch:
          pr.head.repo?.full_name.toLowerCase() ===
          `${repository.owner.login}/${repository.name}`.toLowerCase()
            ? pr.head.ref
            : undefined,
      };
      if (action === "opened") return [{ kind: "pr_opened", ...base }];
      if (action === "synchronize") return [{ kind: "pr_updated", ...base }];
      if (action === "closed" && pr.merged === true) {
        return [{ kind: "pr_merged", ...base }];
      }
      return [];
    }
    default:
      return [];
  }
}
