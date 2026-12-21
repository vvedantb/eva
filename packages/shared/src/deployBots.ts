const DEPLOY_PREVIEW_BOT_LOGINS: ReadonlySet<string> = new Set([
  "vercel[bot]",
  "netlify[bot]",
  "cloudflare-workers-and-pages[bot]",
]);

export function isDeployPreviewBot(login: string | null | undefined): boolean {
  return (
    login !== null &&
    login !== undefined &&
    DEPLOY_PREVIEW_BOT_LOGINS.has(login.toLowerCase())
  );
}
