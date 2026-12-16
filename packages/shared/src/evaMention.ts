/**
 * Who a person's message in a session chat is for (plan
 * `sessions-and-projects.md`, B12): standalone sessions, project task chats
 * and the coordinator alike. A message that `@`-mentions only teammates is a
 * quiet comment between people: it starts no Eva turn, and the teammates are
 * notified. Every other message wakes Eva: no mention, `@Eva`, or `@Eva`
 * together with teammates (Eva leaves their part to them).
 */
export type ChatMessageRoute = "wake" | "quiet";

/**
 * The `@Eva` token id in a chat. Same token shape as a person or data mention
 * (`@[Eva](id)`), so it fits the token pattern (`[a-z0-9_]{16,40}`), but it
 * names no table row. The id keeps its first name so old messages still
 * parse.
 */
export const EVA_MENTION_ID = "eva_coordinator_mention";

/** True when `content` holds an `@Eva` token. */
export function mentionsEva(content: string): boolean {
  return content.includes(`](${EVA_MENTION_ID})`);
}
