import { convexTest } from "convex-test";
import { expect, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "../convex/_sessions/sessionTask";

async function setup() {
  const t = convexTest(schema, modules);
  const subject = "env-test";
  const requestId = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: subject });
    const repoId = await db.insert("githubRepos", {
      owner: "example",
      name: "test",
      installationId: 1,
      connectedBy: userId,
    });
    const parentId = await insertStandaloneSession(db, {
      repoId,
      userId,
      title: "Test",
      status: "active",
      numId: 1,
    });
    return db.insert("envVarRequests", {
      parentId,
      repoId,
      key: "TEST",
      reason: "test",
      scope: "repo",
      status: "pending",
      createdAt: 1,
    });
  });
  const user = t.withIdentity({ subject });
  return {
    decline: () => user.mutation(api.envVarRequests.decline, { requestId }),
    save: (encryptedValue: string) =>
      user.mutation(internal.envVarRequests.commitSave, {
        requestId,
        encryptedValue,
      }),
    read: () =>
      t.run(async ({ db }) => ({
        status: (await db.get(requestId))?.status,
        value: (await db.query("repoEnvVars").first())?.vars[0]?.value,
      })),
  };
}

test("a declined request cannot store a late value", async () => {
  const request = await setup();
  await request.decline();
  await expect(request.save("late")).rejects.toThrow("already answered");
  expect(await request.read()).toEqual({
    status: "declined",
    value: undefined,
  });
});

test("only one answer wins concurrent saves", async () => {
  const request = await setup();
  const results = await Promise.allSettled([
    request.save("first"),
    request.save("second"),
  ]);
  expect(
    results.filter((result) => result.status === "fulfilled"),
  ).toHaveLength(1);
  await expect(request.decline()).rejects.toThrow("already answered");
  expect(await request.read()).toEqual({
    status: "saved",
    value: results[0].status === "fulfilled" ? "first" : "second",
  });
});
