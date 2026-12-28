import { convexTest } from "convex-test";
import { exportJWK, generateKeyPair } from "jose";
import { afterEach, expect, spyOn, test, vi } from "bun:test";
import { api } from "../convex/_generated/api";
import { mcpGetContext } from "../convex/mcp/toolShared";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";
import { spyGlobalFetch } from "./_helpers/spyGlobalFetch";

afterEach(() => {
  vi.restoreAllMocks();
  unstubAllEnvs();
});

test("an existing user resolves without the Node action", async () => {
  const t = convexTest(schema, modules);
  const clerkId = "clerk|mcp-existing";
  const userId = await t.run(({ db }) => db.insert("users", { clerkId }));
  const runAction = spyOn(t, "action");

  expect(
    await mcpGetContext({ runQuery: t.query, runAction: t.action }, clerkId),
  ).toEqual({ userId });
  expect(runAction).not.toHaveBeenCalled();
});

test("an unknown user is created through the Node action", async () => {
  const { privateKey } = await generateKeyPair("ES256", { extractable: true });
  stubEnv("SANDBOX_JWT_PRIVATE_KEY", JSON.stringify(await exportJWK(privateKey)));
  stubEnv("CONVEX_CLOUD_URL", "https://eva-test.convex.cloud");
  const t = convexTest(schema, modules);
  const clerkId = "clerk|mcp-unknown";
  spyGlobalFetch().mockImplementation(
    Object.assign(
      async () =>
        Response.json({
          status: "success",
          value: await t
            .withIdentity({ subject: clerkId })
            .mutation(api.auth.ensureUserExists, {}),
        }),
      { preconnect: () => {} },
    ),
  );
  const runAction = spyOn(t, "action");

  const { userId } = await mcpGetContext(
    { runQuery: t.query, runAction: t.action },
    clerkId,
  );

  expect(runAction).toHaveBeenCalledTimes(1);
  const users = await t.run(({ db }) => db.query("users").collect());
  expect(users.map((user) => [String(user._id), user.clerkId])).toEqual([
    [userId, clerkId],
  ]);
});
