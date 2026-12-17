import type { QueryCtx } from "../_generated/server";
import { resolveDocMentions, type MentionScope } from "./resolveDocMentions";
import { stripSkillTokens } from "./skillToken";

export interface ResolvedMessageTokensResult {
  resolvedMessage: string;
  prefixBlock: string;
}

/** Resolves data `#` mentions and strips visual skill `/` tokens for chat execution prompts. */
export async function resolveMessageTokens(
  ctx: QueryCtx,
  message: string,
  scope: MentionScope,
): Promise<ResolvedMessageTokensResult> {
  const { resolvedMessage: afterDocs, prefixBlock: docBlock } =
    await resolveDocMentions(ctx, message, scope);
  return {
    resolvedMessage: stripSkillTokens(afterDocs),
    prefixBlock: docBlock,
  };
}
