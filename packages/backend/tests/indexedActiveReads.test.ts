import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";


const TIMEOUT_MS = 30_000;

test("the live list uses createdBy for personal work and falls back to userId for old rows", async () => {
  const { t, asUser, repoId, userId } = await fixture();
  await t.run(async ({ db }) => {
    const teammate = await db.insert("users", { clerkId: "teammate" });
    const own = { userId, repoId, status: "closed" as const, personal: true as const };
    await insertStandaloneSession(db, { ...own, title: "old" });
    await insertStandaloneSession(db, { ...own, userId: teammate, createdBy: userId, title: "mine" });
    await insertStandaloneSession(db, { ...own, createdBy: teammate, title: "private" });
    await insertStandaloneSession(db, { ...own, userId: teammate, title: "old private" });
    await insertStandaloneSession(db, { ...own, personal: undefined, userId: teammate, title: "shared", workStatus: "done" });
  });
  const sessions = await asUser.query(api.sessions.list, { repoId });
  expect(sessions.map(s => s.title).sort()).toEqual(["mine", "old", "shared"]);
}, TIMEOUT_MS);
const CLERK_ID = "clerk|indexed-active-reads";

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    return { userId, repoId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

describe("active sandbox sweeps", () => {
  test(
    "find every active session sandbox, and nothing else",
    async () => {
      const f = await fixture();
      const ids = await f.t.run(async (ctx) => {
        const session = (
          title: string,
          status: "active" | "closed",
          sandboxId?: string,
        ) =>
          insertStandaloneSession(ctx.db, {
            repoId: f.repoId,
            userId: f.userId,
            title,
            status,
            ...(sandboxId === undefined ? {} : { sandboxId }),
          });
        const liveSession = await session("Live", "active", "sbx-session");
        await session("Closed", "closed", "sbx-session-old");
        await session("Active, no sandbox yet", "active");
        return { liveSession };
      });

      const sweep = await f.t.query(
        internal.sandboxAutoStop.listActiveSandboxes,
      );
      expect(sweep).toEqual({ sessionIds: [ids.liveSession] });

      const entities = await f.t.query(
        internal.sandboxDaemon.listActiveSandboxEntities,
      );
      expect(entities).toEqual([
        {
          entityTable: "sessions",
          entityId: String(ids.liveSession),
          sandboxId: "sbx-session",
          repoId: f.repoId,
        },
      ]);
    },
    TIMEOUT_MS,
  );
});
