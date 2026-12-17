const DEPLOY_PREVIEW_BOT_LOGINS: ReadonlySet<string> = new Set([
  "vercel[bot]",
  "netlify[bot]",
  "cloudflare-workers-and-pages[bot]",
]);

/**
 * Whether a GitHub login is an App that only posts deploy-preview notices (a
 * preview URL, a build status), never review feedback, so it never wakes an
 * agent. Review bots (Codex, CodeRabbit) are not deploy bots. Case-insensitive.
 */
export function isDeployPreviewBot(login: string | null | undefined): boolean {
  return (
    login !== null &&
    login !== undefined &&
    DEPLOY_PREVIEW_BOT_LOGINS.has(login.toLowerCase())
  );
}
