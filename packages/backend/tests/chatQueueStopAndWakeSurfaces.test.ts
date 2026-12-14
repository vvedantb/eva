import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "../convex/_sessions/sessionTask";


const TIMEOUT_MS = 30_000;

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|runner" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Stopping session",
      status: "stopping",
      sandboxId: "sbx-session",
    });
    return { sessionId };
  });
  return { t, ...ids };
}

type TestConvex = Awaited<ReturnType<typeof fixture>>["t"];

function scheduledDrains(t: TestConvex) {
  return t.run(async (ctx) => {
    const rows = await ctx.db.system.query("_scheduled_functions").collect();
    return rows.filter((row) => row.name.includes("drainQueueQuietly"));
  });
}

describe("a stop that settles re-offers the queue", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test.each([
    ["closed", undefined],
    ["failed", "provider timeout"],
  ])(
    "session stop %s schedules a drain",
    async (_label, error) => {
      const { t, sessionId } = await fixture();

      await t.mutation(internal._sessions.sandbox.markSandboxClosed, {
        sessionId,
        error,
      });

      const drains = await scheduledDrains(t);
      expect(drains.map((row) => row.args[0])).toEqual([
        { parentId: sessionId },
      ]);
    },
    TIMEOUT_MS,
  );
});
