import {
  TURN_CONTINUE_DISPLAY,
  TURN_CONTINUE_PROMPT,
  TURN_MAX_RUNTIME_ERROR,
  USAGE_LIMIT_RESUME_PROMPT,
} from "@eva/shared/agentTurnLimits";
import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { queueAutomaticContinue } from "../convex/_chat/runtimeContinue";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "../convex/_sessions/sessionTask";

const TIMEOUT_MS = 30_000;

async function queueAfterTurn(
  prompt: string,
  reply: string,
  passes = 1,
  errorType?: "rate_limit",
) {
  const t = convexTest(schema, modules);
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|runner" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const now = Date.now();
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId: userId,
      title: "Long load test",
      status: "closed",
    });
    const taskId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId: userId,
    });
    await ctx.db.insert("messages", {
      parentId: taskId,
      role: "user",
      content: prompt,
      timestamp: now - 2,
      userId,
      model: "claude:opus",
    });
    await ctx.db.insert("messages", {
      parentId: taskId,
      role: "assistant",
      content: reply,
      timestamp: now - 1,
      errorType,
    });
    for (let pass = 0; pass < passes; pass++) {
      await queueAutomaticContinue(ctx, taskId, { lastUse1mContext: true });
    }
    return await ctx.db
      .query("queuedMessages")
      .withIndex("by_parent_and_order", (q) => q.eq("parentId", taskId))
      .collect();
  });
}

describe("queueAutomaticContinue", () => {
  test(
    "queues one continue with the chat's model and traits after a runtime-cap failure",
    async () => {
      const queue = await queueAfterTurn(
        "Run the load test",
        `Error: ${TURN_MAX_RUNTIME_ERROR}`,
        2,
      );
      expect(queue).toHaveLength(1);
      expect(queue[0]).toMatchObject({
        content: TURN_CONTINUE_PROMPT,
        displayContent: TURN_CONTINUE_DISPLAY,
        model: "claude:opus",
        use1mContext: true,
      });
    },
    TIMEOUT_MS,
  );

  test(
    "stops after one continue, and ignores other failures",
    async () => {
      expect(
        await queueAfterTurn(
          TURN_CONTINUE_DISPLAY,
          `Error: ${TURN_MAX_RUNTIME_ERROR}`,
        ),
      ).toHaveLength(0);
      expect(
        await queueAfterTurn(
          "Run the load test",
          "Error: The assistant stopped responding. Please try again.",
        ),
      ).toHaveLength(0);
    },
    TIMEOUT_MS,
  );

  test(
    "queues one resume after a usage limit, again after a resume hits it",
    async () => {
      for (const prompt of ["Run the load test", USAGE_LIMIT_RESUME_PROMPT]) {
        const queue = await queueAfterTurn(
          prompt,
          "Error: You've hit your 5-hour limit · resets 6pm (UTC)",
          2,
          "rate_limit",
        );
        expect(queue).toHaveLength(1);
        expect(queue[0]).toMatchObject({
          content: USAGE_LIMIT_RESUME_PROMPT,
          model: "claude:opus",
        });
      }
    },
    TIMEOUT_MS,
  );
});
