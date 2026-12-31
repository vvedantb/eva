import { v } from "convex/values";
import { authQuery } from "./functions";
import { askedMessage, askerName, askText } from "./_mentions/asks";
import { getSessionChatWithAccess } from "./_sessionChats/helpers";
import { coordinatorProjectId } from "./_sessions/record";
import { isOpenAsk, unreadMentions } from "./_sessions/review";

/** The caller's open asks in a chat, newest first: the cards above its message box. */
export const listForChat = authQuery({
  args: { chatId: v.id("sessionChats") },
  returns: v.array(
    v.object({
      _id: v.id("notifications"),
      askedBy: v.optional(v.id("users")),
      name: v.string(),
      text: v.string(),
      threadRootId: v.optional(v.id("messages")),
      message: v.optional(
        v.object({
          messageId: v.id("messages"),
          text: v.string(),
          sentAt: v.number(),
        }),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const { session } = await getSessionChatWithAccess(ctx.db, args.chatId, ctx.userId);
    const [person, mentions] = await Promise.all([
      ctx.db.get(ctx.userId),
      unreadMentions(ctx, coordinatorProjectId(session) ?? session._id),
    ]);
    const asks = mentions.filter((row) => row.userId === ctx.userId && isOpenAsk(row));
    return await Promise.all(
      asks.reverse().map(async (ask) => {
        const [name, message] = await Promise.all([
          askerName(ctx.db, ask),
          ask.threadRootId === undefined ? askedMessage(ctx.db, args.chatId, ask) : undefined,
        ]);
        return {
          _id: ask._id,
          askedBy: ask.askedBy,
          name,
          text: askText(ask, person),
          threadRootId: ask.threadRootId,
          message,
        };
      }),
    );
  },
});
