import { convexTest } from "convex-test";
import { expect, test } from "bun:test";
import type { Doc } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { sessionStateFlagsPatch } from "../convex/_migrations/collapseSessionStateFlags";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

async function migrated(old: Partial<Doc<"sessions">>) {
  const t = convexTest(schema, modules);
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|ada" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
    });
    const id = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Old row",
      status: "closed",
    });
    await ctx.db.patch(id, old);
    const before = await ctx.db.get(id);
    if (!before) throw new Error("row missing");
    const patch = sessionStateFlagsPatch(before);
    if (patch) await ctx.db.patch(id, patch);
    const after = await ctx.db.get(id);
    if (!after) throw new Error("row missing");
    expect(sessionStateFlagsPatch(after)).toBeUndefined();
    return after;
  });
}

test("old hand-off timestamps become one state", async () => {
  const waiting = await migrated({ workStatus: "todo", approvedAt: 1, handedToCoordinatorAt: 1 });
  expect(waiting.handoff).toBe("with_coordinator");
  expect(waiting.approvedAt).toBeUndefined();
  expect((await migrated({ workStatus: "todo", approvedAt: 1 })).handoff).toBe("ready");
  expect(
    (await migrated({ workStatus: "in_progress", approvedAt: 1, handedToCoordinatorAt: 1 })).handoff,
  ).toBe("ready");
});

test("old sandbox flags are dropped", async () => {
  const row = await migrated({ sandboxSetupPending: true, sandboxServicesPending: true });
  expect(row.sandboxSetupPending).toBeUndefined();
  expect(row.sandboxServicesPending).toBeUndefined();
  expect(row.sandboxStartup).toBeUndefined();
});
