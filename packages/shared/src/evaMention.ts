export type ChatMessageRoute = "wake" | "quiet";

export const EVA_MENTION_ID = "eva_coordinator_mention";

export function mentionsEva(content: string): boolean {
  return content.includes(`](${EVA_MENTION_ID})`);
}

const PLAIN_EVA_MENTION = /(^|[^\w@[])@eva\b/gi;

export function withEvaMentionToken(content: string): string {
  return content.replace(PLAIN_EVA_MENTION, `$1@[Eva](${EVA_MENTION_ID})`);
}
