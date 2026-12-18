import { v } from "convex/values";
import { isSystemSentMessage } from "@eva/shared";
import { internalMutation, type MutationCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { readChatPost } from "../_messages/chatPost";
import { stripMentionTokens } from "../_mentions/resolveDocMentions";
import { stripSkillTokens } from "../_mentions/skillToken";
import { loadSessionChat } from "../_sessionChats/helpers";
import { wakeEvaOnQuietMessage } from "../_sessions/execution";
import { replyTriageValidator } from "../validators";
import { TRIAGE_WINDOW, type TriagePost } from "./judge";

const SCAN_LIMIT = 60;

/** A person's post or Eva's reply in the main chat: what Jev reads and what supersedes a pending call. */
function isConversationRow(row: Doc<"messages">): boolean {
  if (row.isSystemAlert === true || row.replyTo !== undefined) return false;
  if (row.role === "assistant") return row.content.trim() !== "";
  return row.userId !== undefined && !isSystemSentMessage(row);
}

/** True when a person posted, or Eva answered, after `row`: the newer state takes the call. */
async function isSuperseded(
  ctx: MutationCtx,
  row: Doc<"messages">,
): Promise<boolean> {
  let scanned = 0;
  for await (const later of ctx.db
    .query("messages")
    .withIndex("by_parent", (q) =>
      q.eq("parentId", row.parentId).gt("_creationTime", row._creationTime),
    )) {
    if (isConversationRow(later)) return true;
    scanned += 1;
    if (scanned >= SCAN_LIMIT) return false;
  }
  return false;
}

async function recentPosts(
  ctx: MutationCtx,
  row: Doc<"messages">,
): Promise<TriagePost[]> {
  const names = new Map<Doc<"users">["_id"], string>();
  const posts: TriagePost[] = [];
  let scanned = 0;
  for await (const earlier of ctx.db
    .query("messages")
    .withIndex("by_parent", (q) =>
      q.eq("parentId", row.parentId).lte("_creationTime", row._creationTime),
    )
    .order("desc")) {
    scanned += 1;
    if (isConversationRow(earlier)) {
      const post = await readChatPost(ctx.db, earlier, names);
      const text = stripSkillTokens(stripMentionTokens(post.text)).trim();
      if (text !== "") {
        posts.push({
          from: post.author.kind === "person" ? post.author.name : "Eva",
          text,
        });
      }
    }
    if (posts.length === TRIAGE_WINDOW || scanned >= SCAN_LIMIT) break;
  }
  return posts.reverse();
}

/**
 * The debounce end of a pending triage. A newer post or Eva's reply makes it
 * `superseded` (the newest message's own call reads this one too); otherwise
 * it returns what Jev reads.
 */
export const claim = internalMutation({
  args: { messageId: v.id("messages") },
  returns: v.union(
    v.null(),
    v.object({
      project: v.string(),
      posts: v.array(v.object({ from: v.string(), text: v.string() })),
    }),
  ),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.messageId);
    if (!row || row.replyTriage?.state !== "pending") return null;
    if (await isSuperseded(ctx, row)) {
      await ctx.db.patch(row._id, { replyTriage: { state: "superseded" } });
      return null;
    }
    const chatId = ctx.db.normalizeId("sessionChats", row.parentId);
    const context = chatId ? await loadSessionChat(ctx.db, chatId) : null;
    if (!context || context.session.owner.kind !== "project") return null;
    const project = await ctx.db.get(context.session.owner.projectId);
    return {
      project: project?.title ?? "Untitled",
      posts: await recentPosts(ctx, row),
    };
  },
});

/**
 * Stores Jev's verdict. `reply` wakes Eva on the message as if it had
 * `@Eva`; `offer` shows "Ask Eva"; `ignore` and `failed` stay quiet. A post
 * that arrived during the call supersedes this one.
 */
export const settle = internalMutation({
  args: { messageId: v.id("messages"), verdict: replyTriageValidator },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.messageId);
    if (!row || row.replyTriage?.state !== "pending") return null;
    if (await isSuperseded(ctx, row)) {
      await ctx.db.patch(row._id, { replyTriage: { state: "superseded" } });
      return null;
    }
    await ctx.db.patch(row._id, { replyTriage: args.verdict });
    if (args.verdict.state !== "reply" || row.userId === undefined) return null;
    const chatId = ctx.db.normalizeId("sessionChats", row.parentId);
    const context = chatId ? await loadSessionChat(ctx.db, chatId) : null;
    if (!context) return null;
    await wakeEvaOnQuietMessage(ctx, { context, row, userId: row.userId });
    return null;
  },
});
