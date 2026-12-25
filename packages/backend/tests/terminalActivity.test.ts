import { convexTest } from "convex-test";
import { expect, test } from "bun:test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { getSandboxActivity } from "../convex/_sandbox/activity";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

async function sourceAfterConnect(isRetry: boolean | undefined) {
  const t = convexTest(schema, modules);
  const sessionId = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|terminal" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    return insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Terminal session",
      status: "active",
      sandboxId: "sbx-terminal",
    });
  });
  const failure = await t
    .withIdentity({ subject: "clerk|terminal" })
    .action(api.pty.connectPty, {
      owner: { kind: "session", sessionId },
      cols: 80,
      rows: 24,
      isRetry,
    })
    .then(
      () => undefined,
      (error: Error) => error.message,
    );
  const activity = await t.run((ctx) =>
    getSandboxActivity(ctx.db, { kind: "session", entityId: sessionId }),
  );
  return { failure, source: activity?.lastUserActivitySource };
}

test("opening a terminal is user activity, an automatic retry is not", async () => {
  const [opened, retried] = [
    await sourceAfterConnect(undefined),
    await sourceAfterConnect(true),
  ];
  expect(opened.source).toBe("terminal");
  expect(retried.source).toBeUndefined();
  expect(retried.failure).toBe(opened.failure);
}, 30_000);
