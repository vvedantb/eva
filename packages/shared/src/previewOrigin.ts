const PROVIDER_ORIGIN = String.raw`[a-z0-9-]+\.(?:vercel\.run|agent37\.app|on\.boat\.dev|trycloudflare\.com)`;

const COMPUTER_HOST = String.raw`eva-(?:folder-)?[a-z0-9]+-\d{1,5}-[0-9a-f]{16}(?:\.[a-z0-9-]+)+`;

/**
 * An origin that a sandbox provider, or the tunnel of a person's own computer,
 * gives for a preview port. `computerHostLabel` makes the first part of a lasting
 * address; its domain is a setting of each Eva.
 */
export const PREVIEW_ORIGIN_PATTERN = new RegExp(`^https://(?:${PROVIDER_ORIGIN}|${COMPUTER_HOST})$`);
