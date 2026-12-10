/**
 * GitHub Apps that only post deploy-preview notices on a PR (a preview URL, a
 * build status). Their comments hold no review feedback, so they never wake
 * an agent. Review bots (Codex, CodeRabbit and the like) are not here.
 */
const DEPLOY_PREVIEW_BOT_LOGINS: ReadonlySet<string> = new Set([
  "vercel[bot]",
  "netlify[bot]",
  "cloudflare-workers-and-pages[bot]",
]);

/** Whether a GitHub login is a deploy-preview bot. Case-insensitive. */
export function isDeployPreviewBot(login: string | null | undefined): boolean {
  return (
    login !== null &&
    login !== undefined &&
    DEPLOY_PREVIEW_BOT_LOGINS.has(login.toLowerCase())
  );
}
