export const RUNNER_PATH = "/computer/runner.mjs";

/** Takes a sealed answer that is too large for a database row. */
export const ANSWER_PATH = "/computer/answer";

/** Followed by the name of a set-up script. */
export const SETUP_PATH_PREFIX = "/computer/setup/";

/** Takes the steps of a set-up script, before the runner exists. */
export const PROGRESS_PATH = "/computer/progress";

/** One computer can be linked to several Evas, each with its own address. */
export function linkKey(siteUrl: string): string {
  return new URL(siteUrl).host.replace(/[^a-z0-9]+/g, "-");
}

export function connectorName(siteUrl: string): string {
  return `eva-link-${linkKey(siteUrl)}`;
}
