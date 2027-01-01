import { convexTest } from "convex-test";
import { expect, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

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

test("pasted keys are saved for people with access, and go to the sandbox of their chat", async () => {
  const t = convexTest(schema, modules);
  const { repoId, sessionId, messageId } = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: "owner" });
    await db.insert("users", { clerkId: "stranger" });
    const repoId = await db.insert("githubRepos", {
      owner: "example",
      name: "test",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(db, {
      repoId,
      userId,
      title: "Test",
      status: "active",
      numId: 1,
      sandboxId: "sandbox-1",
    });
    const messageId = await db.insert("messages", {
      parentId: sessionId,
      role: "user",
      content: "hi",
      timestamp: 1,
    });
    return { repoId, sessionId, messageId };
  });
  const save = (subject: string, key: string, inChat?: string) =>
    t.withIdentity({ subject }).mutation(internal.envVarRequests.commitPasted, {
      repoId,
      inChat,
      secrets: [{ key, encryptedValue: `sealed-${key}` }],
    });

  expect(await save("owner", "FROM_CHAT", sessionId)).toBe("sandbox-1");
  expect(await save("owner", "FROM_THREAD", messageId)).toBe("sandbox-1");
  expect(await save("owner", "NO_CHAT")).toBeNull();
  await expect(save("stranger", "STOLEN", sessionId)).rejects.toThrow();
  await expect(save("owner", "X='';reboot", sessionId)).rejects.toThrow("Invalid secret name");

  const stored = await t.run(async ({ db }) => (await db.query("repoEnvVars").first())?.vars);
  expect(stored?.map(({ key, value }) => [key, value])).toEqual([
    ["FROM_CHAT", "sealed-FROM_CHAT"],
    ["FROM_THREAD", "sealed-FROM_THREAD"],
    ["NO_CHAT", "sealed-NO_CHAT"],
  ]);
});
