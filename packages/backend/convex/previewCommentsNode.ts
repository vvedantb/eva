"use node";

import { v } from "convex/values";
import { z } from "zod";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import {
  annotationRef,
  buildAnnotationPrompt,
  parseAnnotationContext,
} from "@eva/shared/previewAnnotationContext";
import { MAX_CHAT_ATTACHMENTS } from "@eva/shared/attachmentLabels";
import { peopleMentionItems } from "@eva/shared";
import { verifyPreviewCommentsToken } from "./previewGrant";

const SNAPSHOT_PREFIX = "data:image/jpeg;base64,";
const SNAPSHOT_MAX_CHARS = 1_500_000;

const sendBody = z.object({
  feedback: z.string().max(4_000),
  context: z.object({}).loose(),
  snapshot: z
    .string()
    .max(SNAPSHOT_MAX_CHARS)
    .startsWith(SNAPSHOT_PREFIX)
    .optional(),
  attachments: z.array(z.string()).max(MAX_CHAT_ATTACHMENTS).optional(),
});
const resolveBody = z.object({ id: z.string(), resolved: z.boolean() });
const threadBody = z.object({ id: z.string() });
const replyBody = z.object({
  id: z.string(),
  content: z.string().max(4_000),
  attachments: z.array(z.string()).max(MAX_CHAT_ATTACHMENTS).optional(),
});

interface HandleResult {
  status: number;
  json: string;
}

export const handle = internalAction({
  args: {
    op: v.union(
      v.literal("list"),
      v.literal("send"),
      v.literal("upload"),
      v.literal("resolve"),
      v.literal("thread"),
      v.literal("reply"),
      v.literal("people"),
    ),
    token: v.string(),
    body: v.string(),
  },
  returns: v.object({ status: v.number(), json: v.string() }),
  handler: async (ctx, args): Promise<HandleResult> => {
    const fail = (status: number, message: string): HandleResult => ({
      status,
      json: JSON.stringify({ error: message }),
    });
    const claims = await verifyPreviewCommentsToken(args.token);
    if (!claims) return fail(401, "This preview link has expired. Reload it.");
    const { userId, chatId } = claims;
    try {
      if (args.op === "list") {
        const comments: unknown = await ctx.runQuery(
          internal.previewComments.listForUser,
          { userId, chatId },
        );
        return { status: 200, json: JSON.stringify({ comments }) };
      }
      if (args.op === "upload") {
        const url = await ctx.storage.generateUploadUrl();
        return { status: 200, json: JSON.stringify({ url }) };
      }
      if (args.op === "people") {
        const teammates = await ctx.runQuery(
          internal.previewComments.peopleForUser,
          { userId, chatId },
        );
        const people = peopleMentionItems(teammates);
        return { status: 200, json: JSON.stringify({ people }) };
      }
      const raw: unknown = JSON.parse(args.body || "{}");
      if (args.op === "send") {
        const body = sendBody.parse(raw);
        const context = parseAnnotationContext(body.context);
        if (!context) return fail(400, "Invalid request");
        const snapshot = body.snapshot
          ? await ctx.storage.store(
              new Blob(
                [Buffer.from(body.snapshot.slice(SNAPSHOT_PREFIX.length), "base64")],
                { type: "image/jpeg" },
              ),
            )
          : undefined;
        await ctx.runMutation(internal.previewComments.sendForUser, {
          userId,
          chatId,
          feedback: body.feedback,
          prompt: buildAnnotationPrompt(body.feedback, context),
          ref: { ...annotationRef(context), ...(snapshot ? { snapshot } : {}) },
          attachments: body.attachments ?? [],
        });
        return { status: 200, json: JSON.stringify({ ok: true }) };
      }
      if (args.op === "thread") {
        const body = threadBody.parse(raw);
        const replies: unknown = await ctx.runQuery(
          internal.previewComments.threadForUser,
          { userId, chatId, id: body.id },
        );
        return { status: 200, json: JSON.stringify({ replies }) };
      }
      if (args.op === "reply") {
        const body = replyBody.parse(raw);
        await ctx.runMutation(internal.previewComments.replyForUser, {
          userId,
          chatId,
          id: body.id,
          content: body.content,
          attachments: body.attachments ?? [],
        });
        return { status: 200, json: JSON.stringify({ ok: true }) };
      }
      const body = resolveBody.parse(raw);
      await ctx.runMutation(internal.previewComments.setResolvedForUser, {
        userId,
        id: body.id,
        resolved: body.resolved,
      });
      return { status: 200, json: JSON.stringify({ ok: true }) };
    } catch (error) {
      if (error instanceof z.ZodError) return fail(400, "Invalid request");
      const message =
        error instanceof Error
          ? (error.message.split("\n")[0] ?? "").replace(/^Uncaught Error: /, "")
          : "";
      return fail(400, message || "Request failed");
    }
  },
});
