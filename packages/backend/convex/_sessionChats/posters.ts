import {
  chatPosterId,
  withChatPoster,
  type ChatUserAttribution,
} from "@eva/shared";
import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

/**
 * Adds a new main-chat row's person to the chat's stored posters
 * (`posterIds`, the first two people). Called where a person's row is
 * inserted, so the project wake rule (`existingChatSurface`) counts every
 * stored post, not only the loaded ones.
 */
export async function recordChatPoster(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
  row: ChatUserAttribution<Id<"users">>,
): Promise<void> {
  const posterId = chatPosterId(row);
  if (posterId === undefined) return;
  const chat = await ctx.db.get(chatId);
  if (!chat) return;
  const current = chat.posterIds ?? [];
  const next = withChatPoster(current, posterId);
  if (next.length !== current.length) {
    await ctx.db.patch(chatId, { posterIds: next });
  }
}
