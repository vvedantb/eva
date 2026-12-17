import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

/**
 * One-off: moves a chat's preview comments, with their thread replies, to
 * another chat (task chat → project coordinator chat). Ids stay the same, so
 * threads, participants and snapshots carry over. Only quiet comments move:
 * a comment that started a turn keeps its reply in the old chat.
 *
 * `npx convex run _migrations/movePreviewComments:movePreviewComments '{"from":"…","to":"…","dryRun":true}' --prod`
 */
export const movePreviewComments = internalMutation({
  args: {
    from: v.id("sessionChats"),
    to: v.id("sessionChats"),
    dryRun: v.boolean(),
  },
  returns: v.object({
    comments: v.array(v.id("messages")),
    replies: v.array(v.id("messages")),
    skipped: v.array(v.id("messages")),
  }),
  handler: async (ctx, { from, to, dryRun }) => {
    const [source, target] = await Promise.all([ctx.db.get(from), ctx.db.get(to)]);
    if (!source || !target) throw new Error("Chat not found");
    if (source.repoId !== target.repoId) throw new Error("Chats are in different repos");

    const annotated = await ctx.db
      .query("messages")
      .withIndex("by_parent_and_annotation_page", (q) =>
        q.eq("parentId", from).gte("annotation.pagePath", ""),
      )
      .collect();
    const comments: Id<"messages">[] = [];
    const replies: Id<"messages">[] = [];
    const skipped: Id<"messages">[] = [];
    for (const comment of annotated) {
      if (comment.quiet !== true) {
        skipped.push(comment._id);
        continue;
      }
      comments.push(comment._id);
      const thread = await ctx.db
        .query("messages")
        .withIndex("by_parent_and_reply_to", (q) =>
          q.eq("parentId", from).eq("replyTo", comment._id),
        )
        .collect();
      replies.push(...thread.map((row) => row._id));
    }
    if (!dryRun) {
      await Promise.all(
        [...comments, ...replies].map((id) => ctx.db.patch(id, { parentId: to })),
      );
    }
    return { comments, replies, skipped };
  },
});
