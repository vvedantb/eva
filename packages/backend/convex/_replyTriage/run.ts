"use node";

import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import { evaluateDecision } from "../_jev/client";
import { TRIAGE_TAG, triageInput, triageVerdict } from "./judge";

/**
 * Jev reply triage of one quiet message, after the debounce
 * (`postQuietPersonMessage`). Runs off the send path, so a slow or failed
 * Jev call never holds up a message; a failure leaves it quiet.
 */
export const triage = internalAction({
  args: { messageId: v.id("messages") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const input = await ctx.runMutation(internal._replyTriage.state.claim, args);
    if (input === null) return null;
    const outcome = await evaluateDecision(triageInput(input), {
      tag: TRIAGE_TAG,
    });
    await ctx.runMutation(internal._replyTriage.state.settle, {
      messageId: args.messageId,
      verdict: triageVerdict(outcome),
    });
    return null;
  },
});
