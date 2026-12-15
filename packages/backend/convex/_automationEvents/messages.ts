import { describeAlert, TRUSTED_ASSOCIATIONS, type RepoEvent } from "./events";
import { AUTOMATION_COMMENT_MARKER } from "../_github/prComments";
import { isDeployPreviewBot } from "@eva/shared/deployBots";

/** Lines kept from the end of each failed job's log. */
export const LOG_TAIL_LINES = 150;
/** Hard cap on one message, so a runaway log never floods a chat. */
export const MAX_MESSAGE_CHARS = 30_000;
/** CI auto-fix attempts per PR before Eva stops and hands back to a human. */
export const MAX_CI_FIX_ATTEMPTS = 3;

export interface FailedCheck {
  name: string;
  url: string | null;
  summary: string | null;
  logTail: string | null;
}

export interface FeedbackItem {
  author: string;
  bot: boolean;
  body: string;
  url: string;
  path: string | null;
  line: number | null;
}

interface GitHubAuthor {
  login: string;
  type: string;
}

/** The fields Eva reads from GitHub's review, inline and issue comments. */
export interface RawFeedback {
  reviews: ReadonlyArray<{
    user: GitHubAuthor | null;
    author_association: string;
    body: string | null;
    html_url: string;
    submitted_at?: string;
  }>;
  inline: ReadonlyArray<{
    user: GitHubAuthor | null;
    author_association: string;
    body: string;
    html_url: string;
    path: string;
    line?: number | null;
    original_line?: number | null;
    created_at: string;
  }>;
  comments: ReadonlyArray<{
    user: GitHubAuthor | null;
    author_association: string;
    body?: string;
    html_url: string;
    created_at: string;
  }>;
}

/**
 * Which bot remarks count; without it, bots never do. `selfLogin` is Eva's own
 * GitHub App login (`<slug>[bot]`), which the agent posts as too.
 */
export interface BotFeedback {
  selfLogin: string;
}

/**
 * Trusted human feedback newer than `after` (GitHub time), oldest first, and
 * the time of the newest item, which becomes the next run's `after`. Using
 * GitHub's own timestamps rather than Eva's clock means a comment that lands
 * while a batch is being sent is simply picked up by the next one.
 *
 * With `bots`, remarks from GitHub Apps (Codex, CodeRabbit and the like) count
 * too. A bot can only comment where a repo admin installed it, so no
 * association check applies. Eva's own app counts only for automation run
 * comments, so the agent never wakes itself. Deploy-preview bots
 * (`isDeployPreviewBot`) never count.
 */
export function collectFeedback(
  raw: RawFeedback,
  after: number,
  bots?: BotFeedback,
): { items: FeedbackItem[]; newestAt: number | null } {
  const timed: Array<FeedbackItem & { at: number }> = [];
  const add = (
    user: GitHubAuthor | null,
    association: string,
    createdAt: string | undefined,
    item: Omit<FeedbackItem, "author" | "bot">,
  ) => {
    if (user === null) return;
    const bot = user.type === "Bot";
    if (bot) {
      if (bots === undefined || isDeployPreviewBot(user.login)) return;
      const self =
        user.login.toLowerCase() === bots.selfLogin.toLowerCase();
      if (self && !item.body.includes(AUTOMATION_COMMENT_MARKER)) return;
    } else if (!TRUSTED_ASSOCIATIONS.has(association)) {
      return;
    }
    const body = item.body.replace(AUTOMATION_COMMENT_MARKER, "").trim();
    if (createdAt === undefined || !body) return;
    const at = Date.parse(createdAt);
    if (!(at > after)) return;
    timed.push({ ...item, body, author: user.login, bot, at });
  };

  for (const review of raw.reviews) {
    add(review.user, review.author_association, review.submitted_at, {
      body: review.body ?? "",
      url: review.html_url,
      path: null,
      line: null,
    });
  }
  for (const comment of raw.inline) {
    add(comment.user, comment.author_association, comment.created_at, {
      body: comment.body,
      url: comment.html_url,
      path: comment.path,
      line: comment.line ?? comment.original_line ?? null,
    });
  }
  for (const comment of raw.comments) {
    add(comment.user, comment.author_association, comment.created_at, {
      body: comment.body ?? "",
      url: comment.html_url,
      path: null,
      line: null,
    });
  }

  timed.sort((a, b) => a.at - b.at);
  return {
    items: timed.map(({ at: _at, ...item }) => item),
    newestAt: timed.length === 0 ? null : timed[timed.length - 1].at,
  };
}

const ACTIONS_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z /;
// eslint-disable-next-line no-control-regex
const ANSI_ESCAPE = /\u001b\[[0-9;]*m/g;

/** Last `maxLines` lines of a job log, without timestamps or colour codes. */
export function tailLog(log: string, maxLines = LOG_TAIL_LINES): string {
  const lines = log
    .replace(ANSI_ESCAPE, "")
    .split("\n")
    .map((line) => line.replace(ACTIONS_TIMESTAMP, "").trimEnd());
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines.slice(-maxLines).join("\n");
}

export function capLength(text: string): string {
  if (text.length <= MAX_MESSAGE_CHARS) return text;
  return `${text.slice(0, MAX_MESSAGE_CHARS)}\n\n…(truncated)`;
}

export function buildCiFailureMessage(params: {
  prUrl: string;
  prNumber: number;
  headSha: string;
  attempt: number;
  checks: FailedCheck[];
  instructions: string;
}): string {
  const { prUrl, prNumber, headSha, attempt, checks, instructions } = params;
  const sections = checks.map((check) => {
    const heading = check.url
      ? `### ${check.name} ([details](${check.url}))`
      : `### ${check.name}`;
    const parts = [heading];
    if (check.summary) parts.push(check.summary);
    if (check.logTail) parts.push("```\n" + check.logTail + "\n```");
    return parts.join("\n\n");
  });
  return capLength(
    [
      `**CI failed on #${prNumber}** (${prUrl}) at \`${headSha.slice(0, 7)}\` — auto-fix attempt ${attempt} of ${MAX_CI_FIX_ATTEMPTS}.`,
      sections.length > 0
        ? sections.join("\n\n")
        : "GitHub reported a failed check suite but listed no failed check runs. Open the PR's checks to see what failed.",
      instructions,
    ].join("\n\n"),
  );
}

export function buildCiGiveUpMessage(prNumber: number): string {
  return `**CI is still failing on #${prNumber}.** Eva has tried ${MAX_CI_FIX_ATTEMPTS} automatic fixes and is stopping here. Do not push another fix unless asked; summarise what you tried and what you think is still wrong.`;
}

export function buildReviewFeedbackMessage(params: {
  prUrl: string;
  prNumber: number;
  items: FeedbackItem[];
  instructions: string;
}): string {
  const { prUrl, prNumber, items, instructions } = params;
  return capLength(
    [
      `**New review feedback on #${prNumber}** (${prUrl})`,
      quoteFeedback(items),
      instructions,
    ].join("\n\n"),
  );
}

/** Each comment as its author, place and link, then the text as a quote. */
export function quoteFeedback(items: ReadonlyArray<FeedbackItem>): string {
  return items
    .map((item) => {
      const where =
        item.path === null
          ? ""
          : ` on \`${item.path}${item.line === null ? "" : `:${item.line}`}\``;
      const body = item.body
        .trim()
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
      return `**@${item.author}**${where} ([link](${item.url})):\n${body}`;
    })
    .join("\n\n");
}

export function buildIssueTaskDescription(params: {
  issueUrl: string;
  issueNumber: number;
  body: string;
  instructions: string;
}): string {
  const { issueUrl, issueNumber, body, instructions } = params;
  return capLength(
    [
      `GitHub issue #${issueNumber}: ${issueUrl}`,
      body.trim() || "(The issue has no description.)",
      instructions,
    ].join("\n\n"),
  );
}

/** The quick task an alert opens: the alert as data, then the preset's steps. */
export function buildAlertTaskDescription(params: {
  event: Extract<RepoEvent, { kind: "production_alert" }>;
  instructions: string;
}): string {
  return capLength(
    [describeAlert(params.event), params.instructions].join("\n\n"),
  );
}
