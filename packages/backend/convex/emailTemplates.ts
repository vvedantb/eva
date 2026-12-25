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

const ACCENT = "#181818";
const ACCENT_FOREGROUND = "#fcfcfc";
const TEXT = "#181818";
const MUTED = "#727272";
const CANVAS = "#f5f5f5";
const SURFACE = "#f8f8f8";
const SECONDARY = "#ebebeb";
const RADIUS = "16px";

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
  return `<a href="${escapeHtml(href)}" style="display:inline-block;padding:10px 16px;font-size:14px;line-height:20px;font-weight:500;color:${ACCENT_FOREGROUND};background-color:${ACCENT};border-radius:999px;text-decoration:none;white-space:nowrap;">${escapeHtml(label)}</a>`;
}

function renderSecondaryButton(href: string, label: string): string {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;margin:4px 2px;padding:8px 12px;font-size:12px;line-height:16px;font-weight:500;color:${TEXT};background-color:${SECONDARY};border-radius:999px;text-decoration:none;white-space:nowrap;">${escapeHtml(label)}</a>`;
}

function renderTextLink(href: string, label: string): string {
  return `<a href="${escapeHtml(href)}" style="font-weight:500;color:${TEXT};text-decoration:underline;text-underline-offset:3px;white-space:nowrap;">${escapeHtml(label)}</a>`;
}

const DEFAULT_FOOTER_TEXT =
  "You are receiving this email because you have unread notifications. Open the app to manage them.";

function renderLogo(appUrl: string, size: number): string {
  return `<img src="${escapeHtml(`${stripTrailingSlash(appUrl)}/icon.png`)}" width="${size}" height="${size}" alt="Eva" style="display:block;" />`;
}

export function wrapEmailLayout(opts: {
  title: string;
  bodyHtml: string;
  appUrl: string;
  footerText?: string;
  headerHtml?: string;
}): string {
  const headerHtml =
    opts.headerHtml ??
    `<div style="margin-bottom:20px;">${renderLogo(opts.appUrl, 44)}</div>`;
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
  <body style="margin:0;padding:0;background-color:${CANVAS};font-family:${FONT_STACK};letter-spacing:-0.02em;color:${TEXT};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${CANVAS};padding:24px 0;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:${RADIUS};overflow:hidden;">
            <tr>
              <td style="padding:24px;">
                ${headerHtml}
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
    ? `<p style="margin:8px 0 0;font-size:13px;line-height:18px;">${renderTextLink(buildLink(appUrl, n.href), "View")}</p>`
    : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:12px;background-color:${SURFACE};border-radius:${RADIUS};">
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
    <p style="margin:20px 0 0;">${renderButton(buildLink(opts.appUrl, "/inbox"), "View all notifications")}</p>
  `;

  return wrapEmailLayout({ title: heading, bodyHtml, appUrl: opts.appUrl });
}

const VIDEO_WIDTH = 512;

export interface EmailVideo {
  path: string;
  posterUrl?: string;
}

function renderVideo(opts: {
  appUrl: string;
  video: EmailVideo | undefined;
}): string {
  if (opts.video === undefined) return "";
  const { path, posterUrl } = opts.video;
  const href = buildLink(opts.appUrl, path);
  if (posterUrl === undefined) {
    return `<p style="margin:0 0 20px;">${renderButton(href, "Watch the video")}</p>`;
  }
  return `<p style="margin:0 0 20px;"><a href="${escapeHtml(href)}" style="font-size:15px;line-height:22px;font-weight:500;color:${TEXT};"><img src="${escapeHtml(posterUrl)}" width="${VIDEO_WIDTH}" alt="Watch the video" style="display:block;width:100%;max-width:${VIDEO_WIDTH}px;height:auto;border:0;border-radius:12px;" /></a></p>`;
}

export interface AutomationEmailOptions {
  recipientName?: string;
  /** Base URL of the web app, e.g. https://app.example.com (no trailing slash needed). */
  appUrl: string;
  contentHtml: string;
  publishedAt: number;
  heading: string;
  video: EmailVideo | undefined;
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
    ${renderVideo(opts)}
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
  video: EmailVideo | undefined;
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

function renderSurface(innerHtml: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px;background-color:${SURFACE};border-radius:${RADIUS};">
    <tr>
      <td style="padding:16px;">${innerHtml}</td>
    </tr>
  </table>`;
}

function renderChangelogHeader(opts: ChangelogEmailOptions): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-bottom:20px;">
    <tr>
      <td style="padding-right:12px;vertical-align:middle;">${renderLogo(opts.appUrl, 40)}</td>
      <td style="vertical-align:middle;">
        <h1 style="margin:0;font-size:18px;line-height:24px;font-weight:600;color:${TEXT};">What&rsquo;s New</h1>
        <p style="margin:0;font-size:14px;line-height:20px;color:${MUTED};">${escapeHtml(formatChangelogWeek(opts.publishedAt))}</p>
      </td>
    </tr>
  </table>`;
}

function renderTopPick(
  { index, item }: IndexedChangelogItem,
  opts: ChangelogEmailOptions,
): string {
  const button = item.path
    ? renderButton(buildLink(opts.appUrl, item.path), "Try it")
    : renderButton(stripTrailingSlash(opts.appUrl), "Open Eva");
  const vote = (value: "up" | "down", label: string) =>
    renderSecondaryButton(
      opts.feedbackUrl({ itemIndex: index, vote: value }),
      label,
    );
  return renderSurface(`
    <p style="margin:0 0 8px;font-size:12px;line-height:16px;font-weight:500;color:${MUTED};">Top pick</p>
    <h2 style="margin:0;font-size:20px;line-height:28px;font-weight:600;color:${TEXT};">${escapeHtml(item.title)}</h2>
    <p style="margin:4px 0 16px;font-size:14px;line-height:20px;color:${TEXT};">${escapeHtml(item.summary)}</p>
    ${button}&nbsp;
    ${vote("up", "👍 Useful")}${vote("down", "👎 Not useful")}
  `);
}

function renderSection(
  category: ChangelogCategory,
  entries: IndexedChangelogItem[],
  appUrl: string,
): string {
  const items = entries.map(({ item }) => {
    const tryIt = item.path
      ? ` ${renderTextLink(buildLink(appUrl, item.path), "Try it")}`
      : "";
    return `<p style="margin:12px 0 0;font-size:14px;line-height:20px;color:${MUTED};"><strong style="font-weight:600;color:${TEXT};">${escapeHtml(item.title)}</strong><br />${escapeHtml(item.summary)}${tryIt}</p>`;
  });
  return renderSurface(`
    <h2 style="margin:0;font-size:14px;line-height:20px;font-weight:500;color:${TEXT};">${escapeHtml(CHANGELOG_CATEGORIES[category].heading)}</h2>
    ${items.join("")}
  `);
}

function renderEmailRating(opts: ChangelogEmailOptions): string {
  const ratings = [
    { vote: "love", label: "😍 Loved it" },
    { vote: "ok", label: "🙂 It was fine" },
    { vote: "meh", label: "😐 Not for me" },
  ] as const;
  const buttons = ratings
    .map(({ vote, label }) =>
      renderSecondaryButton(opts.feedbackUrl({ vote }), label),
    )
    .join("");
  return `<div style="padding-top:24px;text-align:center;">
    <p style="margin:0 0 8px;font-size:14px;line-height:20px;font-weight:500;color:${TEXT};">How was this week&rsquo;s update?</p>
    ${buttons}
    <p style="margin:8px 0 0;font-size:12px;line-height:16px;color:${MUTED};">Or reply to this email and tell us anything.</p>
  </div>`;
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

  return wrapEmailLayout({
    title: "What's New",
    headerHtml: renderChangelogHeader(opts),
    bodyHtml: `
      ${renderVideo(opts)}
      ${renderTopPick(topPick, opts)}
      ${sections.join("")}
      ${renderEmailRating(opts)}
    `,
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
