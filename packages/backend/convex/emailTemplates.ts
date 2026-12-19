import { escapeHtml } from "@eva/shared/escapeHtml";
import { isInternalAppHref } from "@eva/shared/safeUrl";
import {
  CHANGELOG_CATEGORIES,
  changelogSections,
  changelogTopPick,
  type Changelog,
  type ChangelogCategory,
  type ChangelogFeedback,
  type IndexedChangelogItem,
} from "./_changelog/entry";

export interface DigestNotification {
  title: string;
  message?: string;
  href?: string;
  type: string;
  createdAt: number;
  contextLabel?: string;
}

export interface DigestEmailOptions {
  recipientName?: string;
  /** Base URL of the web app, e.g. https://app.example.com (no trailing slash needed). */
  appUrl: string;
  notifications: DigestNotification[];
  heading?: string;
  subtext?: string;
}

const BRAND = "#4f46e5";
const TEXT = "#111827";
const MUTED = "#6b7280";
const SURFACE = "#f3f4f6";

const FONT_STACK =
  "'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function renderGreeting(recipientName?: string): string {
  return recipientName ? `Hi ${escapeHtml(recipientName)},` : "Hi,";
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function formatDate(timestamp: number): string {
  const d = new Date(timestamp);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function buildLink(appUrl: string, href: string): string {
  const base = stripTrailingSlash(appUrl);
  const path = href.startsWith("/") ? href : `/${href}`;
  return isInternalAppHref(path) ? `${base}${path}` : base;
}

function renderButton(href: string, label: string): string {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;padding:10px 18px;font-size:14px;font-weight:600;color:#ffffff;background-color:${BRAND};border-radius:8px;text-decoration:none;">${escapeHtml(label)}</a>`;
}

const DEFAULT_FOOTER_TEXT =
  "You are receiving this email because you have unread notifications. Open the app to manage them.";

export function wrapEmailLayout(opts: {
  title: string;
  bodyHtml: string;
  appUrl: string;
  footerText?: string;
}): string {
  const logoUrl = `${stripTrailingSlash(opts.appUrl)}/icon.png`;
  const footerText = opts.footerText ?? DEFAULT_FOOTER_TEXT;
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(opts.title)}</title>
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
    </style>
  </head>
  <body style="margin:0;padding:0;background-color:${SURFACE};font-family:${FONT_STACK};color:${TEXT};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${SURFACE};padding:24px 0;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:12px;overflow:hidden;">
            <tr>
              <td style="padding:28px 32px;">
                <img src="${escapeHtml(logoUrl)}" width="44" height="44" alt="Eva" style="display:block;border-radius:12px;margin-bottom:20px;" />
                ${opts.bodyHtml}
              </td>
            </tr>
          </table>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
            <tr>
              <td align="center" style="padding:20px 32px 0;">
                <p style="margin:0;font-size:12px;line-height:18px;color:${MUTED};">
                  ${escapeHtml(footerText)}
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function renderNotification(n: DigestNotification, appUrl: string): string {
  const context = n.contextLabel
    ? `<p style="margin:4px 0 0;font-size:13px;line-height:18px;color:${MUTED};">${escapeHtml(n.contextLabel)}</p>`
    : "";
  const message = n.message
    ? `<p style="margin:4px 0 0;font-size:14px;line-height:20px;color:${MUTED};">${escapeHtml(n.message)}</p>`
    : "";
  const link = n.href
    ? `<a href="${escapeHtml(buildLink(appUrl, n.href))}" style="display:inline-block;margin-top:8px;font-size:13px;font-weight:600;color:${BRAND};text-decoration:none;">View &rarr;</a>`
    : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:12px;background-color:${SURFACE};border-radius:10px;">
    <tr>
      <td style="padding:16px 18px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          <tr>
            <td style="font-size:15px;font-weight:600;line-height:21px;color:${TEXT};">${escapeHtml(n.title)}</td>
            <td align="right" style="font-size:12px;color:${MUTED};white-space:nowrap;padding-left:12px;">${escapeHtml(formatDate(n.createdAt))}</td>
          </tr>
        </table>
        ${context}
        ${message}
        ${link}
      </td>
    </tr>
  </table>`;
}

export function buildNotificationDigestHtml(opts: DigestEmailOptions): string {
  const count = opts.notifications.length;
  const greeting = renderGreeting(opts.recipientName);
  const heading =
    opts.heading ??
    `You have ${count} unread notification${count === 1 ? "" : "s"}`;
  const rows = opts.notifications
    .map((n) => renderNotification(n, opts.appUrl))
    .join("");
  const subtext = opts.subtext
    ? `<p style="margin:0 0 20px;font-size:13px;line-height:18px;color:${MUTED};">${escapeHtml(opts.subtext)}</p>`
    : "";

  const bodyHtml = `
    <p style="margin:0 0 4px;font-size:15px;line-height:22px;color:${TEXT};">${greeting}</p>
    <h1 style="margin:0 0 ${opts.subtext ? "6px" : "20px"};font-size:20px;line-height:28px;font-weight:700;color:${TEXT};">${heading}</h1>
    ${subtext}
    ${rows}
    <a href="${escapeHtml(buildLink(opts.appUrl, "/inbox"))}" style="display:inline-block;margin-top:8px;padding:10px 18px;font-size:14px;font-weight:600;color:#ffffff;background-color:${BRAND};border-radius:8px;text-decoration:none;">View all notifications</a>
  `;

  return wrapEmailLayout({ title: heading, bodyHtml, appUrl: opts.appUrl });
}

export interface AutomationEmailOptions {
  recipientName?: string;
  /** Base URL of the web app, e.g. https://app.example.com (no trailing slash needed). */
  appUrl: string;
  contentHtml: string;
  publishedAt: number;
  heading: string;
}

/**
 * Builds an automation result announcement email (e.g. the weekly changelog).
 * The caller converts the stored markdown to HTML (contentHtml) before passing
 * it in, so this stays a pure module with no markdown dependency.
 */
export function buildAutomationEmailHtml(opts: AutomationEmailOptions): string {
  const greeting = renderGreeting(opts.recipientName);

  const bodyHtml = `
    <p style="margin:0 0 4px;font-size:15px;line-height:22px;color:${TEXT};">${greeting}</p>
    <h1 style="margin:0 0 4px;font-size:20px;line-height:28px;font-weight:700;color:${TEXT};">${escapeHtml(opts.heading)}</h1>
    <p style="margin:0 0 20px;font-size:13px;color:${MUTED};">${escapeHtml(formatDate(opts.publishedAt))}</p>
    <div style="font-size:14px;line-height:22px;color:${TEXT};">${opts.contentHtml}</div>
    <p style="margin:24px 0 0;">
      ${renderButton(stripTrailingSlash(opts.appUrl), "Open the app")}
    </p>
  `;

  return wrapEmailLayout({
    title: opts.heading,
    bodyHtml,
    appUrl: opts.appUrl,
    footerText:
      "You are receiving this email because email notifications are enabled. Open the app to manage them.",
  });
}

export interface ChangelogEmailOptions {
  /** Base URL of the web app, e.g. https://app.example.com (no trailing slash needed). */
  appUrl: string;
  changelog: Changelog;
  publishedAt: number;
  feedbackUrl: (feedback: ChangelogFeedback) => string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function isoWeek(timestamp: number): number {
  const d = new Date(timestamp);
  const day = d.getUTCDay() || 7;
  const thursday = Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate() + 4 - day,
  );
  const yearStart = Date.UTC(new Date(thursday).getUTCFullYear(), 0, 1);
  return Math.ceil(((thursday - yearStart) / DAY_MS + 1) / 7);
}

function formatChangelogWeek(publishedAt: number): string {
  const start = new Date(publishedAt - 7 * DAY_MS);
  const end = new Date(publishedAt - DAY_MS);
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
  const sameMonth = sameYear && start.getUTCMonth() === end.getUTCMonth();
  const from = sameMonth
    ? `${start.getUTCDate()}`
    : sameYear
      ? `${start.getUTCDate()} ${MONTHS[start.getUTCMonth()]}`
      : formatDate(start.getTime());
  return `Week ${isoWeek(start.getTime())} · ${from}–${formatDate(end.getTime())}`;
}

/** A rounded pill link with an emoji and a word, for one-click votes. */
function renderVotePill(href: string, emoji: string, label: string): string {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;margin:0 6px 8px 0;padding:7px 14px;border-radius:999px;background-color:#ffffff;font-size:13px;line-height:18px;font-weight:600;color:${TEXT};text-decoration:none;white-space:nowrap;">${emoji}&nbsp;&nbsp;${label}</a>`;
}

function renderWeekSummary(changelog: Changelog): string {
  return changelogSections(changelog)
    .map(
      ({ category, items }) =>
        `${items.length} ${CHANGELOG_CATEGORIES[category].tag.toLowerCase()}`,
    )
    .join(" &middot; ");
}

function renderTopPick(
  { index, item }: IndexedChangelogItem,
  opts: ChangelogEmailOptions,
): string {
  const href = item.path
    ? buildLink(opts.appUrl, item.path)
    : stripTrailingSlash(opts.appUrl);
  const vote = (v: "up" | "down", emoji: string, label: string) =>
    renderVotePill(
      opts.feedbackUrl({ itemIndex: index, vote: v }),
      emoji,
      label,
    );
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:28px 0 36px;background-color:${SURFACE};border-radius:16px;">
    <tr>
      <td style="padding:28px;">
        <p style="margin:0 0 10px;font-size:12px;line-height:16px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${BRAND};">Top pick</p>
        <p style="margin:0;font-size:22px;line-height:28px;font-weight:700;letter-spacing:-0.01em;color:${TEXT};">${escapeHtml(item.title)}</p>
        <p style="margin:10px 0 22px;font-size:15px;line-height:24px;color:${TEXT};">${escapeHtml(item.summary)}</p>
        ${renderButton(href, item.path ? "Try it" : "Open Eva")}
        <p style="margin:24px 0 10px;font-size:13px;line-height:18px;color:${MUTED};">Is this useful?</p>
        ${vote("up", "&#128077;", "Yes")}${vote("down", "&#128078;", "Not really")}
      </td>
    </tr>
  </table>`;
}

function renderSection(
  category: ChangelogCategory,
  entries: IndexedChangelogItem[],
  appUrl: string,
): string {
  const rows = entries.map(({ item }) => {
    const tryIt = item.path
      ? `<p style="margin:6px 0 0;"><a href="${escapeHtml(buildLink(appUrl, item.path))}" style="font-size:13px;line-height:18px;font-weight:600;color:${BRAND};text-decoration:none;">Try it &rarr;</a></p>`
      : "";
    return `<tr><td style="padding:0 0 18px;">
      <p style="margin:0;font-size:15px;line-height:22px;font-weight:600;color:${TEXT};">${escapeHtml(item.title)}</p>
      <p style="margin:2px 0 0;font-size:14px;line-height:21px;color:${MUTED};">${escapeHtml(item.summary)}</p>
      ${tryIt}
    </td></tr>`;
  });
  return `<h2 style="margin:0 0 14px;font-size:16px;line-height:24px;font-weight:700;color:${TEXT};">${escapeHtml(CHANGELOG_CATEGORIES[category].heading)}</h2>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:14px;">${rows.join("")}</table>`;
}

function renderEmailRating(opts: ChangelogEmailOptions): string {
  const faces = [
    { vote: "love", emoji: "&#128525;", label: "Loved it" },
    { vote: "ok", emoji: "&#128578;", label: "It was fine" },
    { vote: "meh", emoji: "&#128528;", label: "Not for me" },
  ] as const;
  const links = faces
    .map(({ vote, emoji, label }) =>
      renderVotePill(opts.feedbackUrl({ vote }), emoji, label),
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px;background-color:${SURFACE};border-radius:16px;">
    <tr>
      <td align="center" style="padding:24px 20px 18px;">
        <p style="margin:0 0 14px;font-size:15px;line-height:22px;font-weight:600;color:${TEXT};">How was this week&rsquo;s update?</p>
        ${links}
        <p style="margin:8px 0 0;font-size:13px;line-height:18px;color:${MUTED};">Or reply to this email and tell us anything.</p>
      </td>
    </tr>
  </table>`;
}

export function buildChangelogEmailHtml(opts: ChangelogEmailOptions): string {
  const topPick = changelogTopPick(opts.changelog);
  const sections = changelogSections(opts.changelog).flatMap(
    ({ category, items }) => {
      const rest = items.filter(({ index }) => index !== topPick.index);
      return rest.length > 0
        ? [renderSection(category, rest, opts.appUrl)]
        : [];
    },
  );

  const bodyHtml = `
    <p style="margin:0 0 6px;font-size:13px;line-height:18px;color:${MUTED};">${escapeHtml(formatChangelogWeek(opts.publishedAt))}</p>
    <h1 style="margin:0 0 6px;font-size:28px;line-height:34px;font-weight:700;letter-spacing:-0.02em;color:${TEXT};">What&rsquo;s new in Eva</h1>
    <p style="margin:0;font-size:14px;line-height:20px;color:${MUTED};">${renderWeekSummary(opts.changelog)}</p>
    ${renderTopPick(topPick, opts)}
    ${sections.join("")}
    ${renderEmailRating(opts)}
  `;

  return wrapEmailLayout({
    title: "What's new in Eva",
    bodyHtml,
    appUrl: opts.appUrl,
    footerText:
      "You are receiving this email because email notifications are enabled. Open the app to manage them.",
  });
}

/** The page a changelog vote link opens: a thank-you, or a notice that the item is gone. */
export function buildChangelogVotePageHtml(opts: {
  appUrl: string;
  recorded: boolean;
}): string {
  const heading = opts.recorded
    ? "Thanks for your feedback"
    : "This update is no longer available";
  const message = opts.recorded
    ? "Your feedback helps us decide what to improve next. To change it, click another option in the same email."
    : "We could not record your feedback because this changelog entry no longer exists.";
  const bodyHtml = `
    <h1 style="margin:0 0 8px;font-size:20px;line-height:28px;font-weight:700;color:${TEXT};">${heading}</h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:22px;color:${MUTED};">${message}</p>
    ${renderButton(stripTrailingSlash(opts.appUrl), "Open the app")}
  `;
  return wrapEmailLayout({
    title: heading,
    bodyHtml,
    appUrl: opts.appUrl,
    footerText: "You opened a feedback link from the Eva weekly changelog email.",
  });
}

export interface AgentEmailOptions {
  recipientName?: string;
  /** Base URL of the web app, e.g. https://app.example.com (no trailing slash needed). */
  appUrl: string;
  subject: string;
  contentHtml: string;
}

/**
 * The shell for the MCP `send_email` tool: an agent mailing its own user a
 * result. The caller renders the markdown body, so this stays a pure module.
 */
export function buildAgentEmailHtml(opts: AgentEmailOptions): string {
  const greeting = renderGreeting(opts.recipientName);

  const bodyHtml = `
    <p style="margin:0 0 4px;font-size:15px;line-height:22px;color:${TEXT};">${greeting}</p>
    <h1 style="margin:0 0 20px;font-size:20px;line-height:28px;font-weight:700;color:${TEXT};">${escapeHtml(opts.subject)}</h1>
    <div style="font-size:14px;line-height:22px;color:${TEXT};">${opts.contentHtml}</div>
    <p style="margin:24px 0 0;">
      ${renderButton(stripTrailingSlash(opts.appUrl), "Open the app")}
    </p>
  `;

  return wrapEmailLayout({
    title: opts.subject,
    bodyHtml,
    appUrl: opts.appUrl,
    footerText:
      "An Eva agent you were running sent this email at your request.",
  });
}
