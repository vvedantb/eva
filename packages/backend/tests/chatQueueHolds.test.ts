import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import {
  findUsageLimitHold,
  isHeldByUsageLimit,
  USAGE_LIMIT_QUEUE_RESUME_DELAY_MS,
} from "../convex/_queues/usageLimitReset";
import { claimUsageLimitedComments } from "../convex/_messages/commentAnswers";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";


const TIMEOUT_MS = 30_000;

const HOUR_MS = 60 * 60 * 1000;

describe("findUsageLimitHold", () => {
  const now = 1_000_000;

  test("holds until the reset plus the resume delay", async () => {
    const hold = await findUsageLimitHold(
      [
        {
          role: "assistant",
          errorType: "rate_limit",
          limitResetAt: now + HOUR_MS,
        },
        { role: "user", model: "claude:sonnet" },
      ],
      now,
    );
    expect(hold).toEqual({
      resumeAt: now + HOUR_MS + USAGE_LIMIT_QUEUE_RESUME_DELAY_MS,
      model: "claude:sonnet",
      accountId: undefined,
    });
  });

  test("names the account that ran out, or Team", async () => {
    const failed = {
      role: "assistant",
      errorType: "rate_limit",
      limitResetAt: now + HOUR_MS,
    };
    expect(
      (await findUsageLimitHold(
        [failed, { role: "user", credentialAccountId: "acc-ana" }],
        now,
      ))?.accountId,
    ).toBe("acc-ana");
    expect(
      (await findUsageLimitHold(
        [failed, { role: "user", credentialSourceLabel: "Team" }],
        now,
      ))?.accountId,
    ).toBeNull();
  });

  test("looks past system alerts to the newest real turn", async () => {
    const hold = await findUsageLimitHold(
      [
        { role: "assistant", isSystemAlert: true },
        {
          role: "assistant",
          errorType: "rate_limit",
          limitResetAt: now + HOUR_MS,
        },
      ],
      now,
    );
    expect(hold?.model).toBeUndefined();
    expect(hold).not.toBeNull();
  });

  test("releases once the resume time has passed", async () => {
    const hold = await findUsageLimitHold(
      [
        {
          role: "assistant",
          errorType: "rate_limit",
          limitResetAt: now - USAGE_LIMIT_QUEUE_RESUME_DELAY_MS,
        },
      ],
      now,
    );
    expect(hold).toBeNull();
  });

  test("keeps holding when messages were sent after the failure", async () => {
    const hold = await findUsageLimitHold(
      [
        { role: "user", model: "claude:opus" },
        {
          role: "assistant",
          errorType: "rate_limit",
          limitResetAt: now + HOUR_MS,
        },
        { role: "user", model: "claude:sonnet" },
      ],
      now,
    );
    expect(hold?.model).toBe("claude:sonnet");
  });

  test("does not hold when a later turn succeeded", async () => {
    const hold = await findUsageLimitHold(
      [
        { role: "assistant" },
        { role: "user" },
        {
          role: "assistant",
          errorType: "rate_limit",
          limitResetAt: now + HOUR_MS,
        },
      ],
      now,
    );
    expect(hold).toBeNull();
  });

  test("does not hold a limit with no reset time", async () => {
    expect(
      await findUsageLimitHold([{ role: "assistant", errorType: "rate_limit" }], now),
    ).toBeNull();
  });
});

describe("isHeldByUsageLimit", () => {
  const hold = {
    resumeAt: 1,
    model: "claude:sonnet",
    accountId: "acc-ana",
  };

  test("holds the same provider and account", () => {
    expect(isHeldByUsageLimit(hold, "claude:opus", "acc-ana")).toBe(true);
  });

  test("releases another account on the same provider", () => {
    expect(isHeldByUsageLimit(hold, "claude:sonnet", "acc-ben")).toBe(false);
    expect(isHeldByUsageLimit(hold, "claude:sonnet", null)).toBe(false);
  });

  test("releases another provider", () => {
    expect(isHeldByUsageLimit(hold, "codex:gpt-5.6", "acc-ana")).toBe(false);
  });

  test("an unstamped turn holds every account", () => {
    expect(
      isHeldByUsageLimit(
        { ...hold, accountId: undefined },
        "claude:sonnet",
        "acc-ben",
      ),
    ).toBe(true);
  });
});

async function fixture(options: {
  sandboxStatus: "active" | "closed";
  queuedModel: "claude:sonnet" | "codex:gpt-5.6";
  hitLimit: boolean;
  limitOnOwnAccount?: boolean;
}) {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|runner" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const now = Date.now();
    const accountId = options.limitOnOwnAccount
      ? await ctx.db.insert("userProviderAccounts", {
          userId,
          provider: "claude",
          label: "Mine",
          credentials: [],
          createdAt: now,
          updatedAt: now,
        })
      : undefined;
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Ran once",
      status: options.sandboxStatus,
      sandboxId: "sbx-session",
    });
    const chatId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId,
    });
    if (options.hitLimit) {
      await ctx.db.insert("messages", {
        parentId: chatId,
        role: "user",
        content: "fix the header",
        timestamp: now - 2,
        model: "claude:sonnet" as const,
        credentialSourceLabel: accountId === undefined ? "Team" : "Mine",
        credentialAccountId: accountId,
      });
      await ctx.db.insert("messages", {
        parentId: chatId,
        role: "assistant",
        content: "Error: You've hit your session limit · resets 4pm (UTC)",
        timestamp: now - 1,
        finishedAt: now - 1,
        errorType: "rate_limit" as const,
        limitResetAt: now + HOUR_MS,
      });
    }
    await ctx.db.insert("queuedMessages", {
      parentId: chatId,
      content: "and also rename the button",
      createdAt: now,
      order: now,
      userId,
      model: options.queuedModel,
    });
    return { sessionId, chatId };
  });
  return { t, ...ids };
}

function queueLength(
  t: ReturnType<typeof convexTest>,
  chatId: Id<"sessionChats">,
) {
  return t.run(async (ctx) => {
    const rows = await ctx.db
      .query("queuedMessages")
      .withIndex("by_parent_and_order", (q) => q.eq("parentId", chatId))
      .collect();
    return rows.length;
  });
}

function scheduledResumes(t: ReturnType<typeof convexTest>) {
  return t.run(async (ctx) => {
    const rows = await ctx.db.system.query("_scheduled_functions").collect();
    return rows.filter((row) => row.name.includes("drainQueueQuietly"));
  });
}

describe("a quiet drain", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test(
    "wakes a sleeping sandbox instead of starting the turn",
    async () => {
      const { t, sessionId, chatId } = await fixture({
        sandboxStatus: "closed",
        queuedModel: "claude:sonnet",
        hitLimit: false,
      });

      await t.mutation(internal._queues.helpers.drainQueueQuietly, {
        parentId: chatId,
      });

      expect(await queueLength(t, chatId)).toBe(1);
      const session = await t.run((ctx) => ctx.db.get(sessionId));
      expect(session?.status).toBe("starting");
    },
    TIMEOUT_MS,
  );

  test(
    "holds a same-provider message after a usage limit and books the resume",
    async () => {
      const { t, sessionId, chatId } = await fixture({
        sandboxStatus: "closed",
        queuedModel: "claude:sonnet",
        hitLimit: true,
      });

      await t.mutation(internal._queues.helpers.drainQueueQuietly, {
        parentId: chatId,
      });

      expect(await queueLength(t, chatId)).toBe(1);
      const session = await t.run((ctx) => ctx.db.get(sessionId));
      expect(session?.status).toBe("closed");
      const resumes = await scheduledResumes(t);
      expect(resumes).toHaveLength(1);
      expect(resumes[0]?.scheduledTime).toBeGreaterThan(
        Date.now() + HOUR_MS,
      );
    },
    TIMEOUT_MS,
  );

  test(
    "does not hold a message moved to another provider",
    async () => {
      const { t, sessionId, chatId } = await fixture({
        sandboxStatus: "closed",
        queuedModel: "codex:gpt-5.6",
        hitLimit: true,
      });

      await t.mutation(internal._queues.helpers.drainQueueQuietly, {
        parentId: chatId,
      });

      const session = await t.run((ctx) => ctx.db.get(sessionId));
      expect(session?.status).toBe("starting");
      expect(await scheduledResumes(t)).toHaveLength(0);
    },
    TIMEOUT_MS,
  );

  test(
    "does not hold a message on another account of the same provider",
    async () => {
      const { t, sessionId, chatId } = await fixture({
        sandboxStatus: "closed",
        queuedModel: "claude:sonnet",
        hitLimit: true,
        limitOnOwnAccount: true,
      });

      await t.mutation(internal._queues.helpers.drainQueueQuietly, {
        parentId: chatId,
      });

      const session = await t.run((ctx) => ctx.db.get(sessionId));
      expect(session?.status).toBe("starting");
      expect(await scheduledResumes(t)).toHaveLength(0);
    },
    TIMEOUT_MS,
  );
});

describe("a Stop", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test(
    "holds what was queued before it until the user presses Steer",
    async () => {
      const { t, sessionId, chatId } = await fixture({
        sandboxStatus: "closed",
        queuedModel: "claude:sonnet",
        hitLimit: false,
      });
      const stoppedAt = Date.now() + 1;
      await t.run((ctx) => ctx.db.patch(chatId, { queueHeldAt: stoppedAt }));

      await t.mutation(internal._queues.helpers.drainQueueQuietly, {
        parentId: chatId,
      });

      expect(await queueLength(t, chatId)).toBe(1);
      let session = await t.run((ctx) => ctx.db.get(sessionId));
      expect(session?.status).toBe("closed");

      const queuedId = await t.run(async (ctx) => {
        const row = await ctx.db
          .query("queuedMessages")
          .withIndex("by_parent_and_order", (q) => q.eq("parentId", chatId))
          .first();
        return row?._id;
      });
      if (queuedId === undefined) throw new Error("queued message missing");
      await t
        .withIdentity({ subject: "clerk|runner" })
        .mutation(api.queuedMessages.steer, { id: queuedId });

      const chat = await t.run((ctx) => ctx.db.get(chatId));
      expect(chat?.queueHeldAt).toBeUndefined();
      session = await t.run((ctx) => ctx.db.get(sessionId));
      expect(session?.status).toBe("starting");
    },
    TIMEOUT_MS,
  );
});

describe("claimUsageLimitedComments", () => {
  test(
    "moves comments from usage-limited turns back to the last reply that worked",
    async () => {
      const { t, chatId } = await fixture({
        sandboxStatus: "active",
        queuedModel: "claude:sonnet",
        hitLimit: false,
      });
      const ids = await t.run(async (ctx) => {
        const now = Date.now();
        const annotation = { element: "<p>", pagePath: "/" };
        const reply = (errorType?: "rate_limit") =>
          ctx.db.insert("messages", {
            parentId: chatId,
            role: "assistant",
            content: errorType ? "Error: limit" : "Done.",
            timestamp: now,
            finishedAt: now,
            ...(errorType ? { errorType, limitResetAt: now + HOUR_MS } : {}),
          });
        const comment = (answerId: Id<"messages">) =>
          ctx.db.insert("messages", {
            parentId: chatId,
            role: "user",
            content: "make it bold",
            timestamp: now,
            annotation,
            answerId,
          });
        const worked = await reply();
        const answered = await comment(worked);
        const firstLimit = await reply("rate_limit");
        const first = await comment(firstLimit);
        const secondLimit = await reply("rate_limit");
        const second = await comment(secondLimit);
        const resume = await reply();
        await claimUsageLimitedComments(ctx, chatId, resume);
        return { worked, answered, first, second, resume };
      });
      const answerOf = (id: Id<"messages">) =>
        t.run(async (ctx) => (await ctx.db.get(id))?.answerId);
      expect(await answerOf(ids.first)).toBe(ids.resume);
      expect(await answerOf(ids.second)).toBe(ids.resume);
      expect(await answerOf(ids.answered)).toBe(ids.worked);
    },
    TIMEOUT_MS,
  );
});

describe("previewComments.list during a usage-limit hold", () => {
  test(
    "shows the resume time on a queued comment and on the comment whose reply failed",
    async () => {
      const { t, chatId } = await fixture({
        sandboxStatus: "active",
        queuedModel: "claude:sonnet",
        hitLimit: true,
      });
      const annotation = { element: "<p>", pagePath: "/" };
      const resumeAt = await t.run(async (ctx) => {
        const failed = await ctx.db
          .query("messages")
          .withIndex("by_parent", (q) => q.eq("parentId", chatId))
          .order("desc")
          .first();
        const queued = await ctx.db.query("queuedMessages").first();
        if (!failed?.limitResetAt || !queued) throw new Error("fixture rows missing");
        await ctx.db.patch(queued._id, { annotation });
        return failed.limitResetAt + USAGE_LIMIT_QUEUE_RESUME_DELAY_MS;
      });
      const heldTimes = async () => {
        const comments = await t
          .withIdentity({ subject: "clerk|runner" })
          .query(api.previewComments.list, { chatId });
        return comments.map(({ kind, heldUntil }) => ({ kind, heldUntil }));
      };
      expect(await heldTimes()).toEqual([{ kind: "queued", heldUntil: resumeAt }]);

      await t.run(async (ctx) => {
        const [prompt, failed] = await ctx.db
          .query("messages")
          .withIndex("by_parent", (q) => q.eq("parentId", chatId))
          .collect();
        if (!prompt || !failed) throw new Error("fixture rows missing");
        await ctx.db.patch(prompt._id, { annotation, answerId: failed._id });
      });
      expect(await heldTimes()).toEqual([
        { kind: "queued", heldUntil: resumeAt },
        { kind: "message", heldUntil: resumeAt },
      ]);
    },
    TIMEOUT_MS,
  );
});
