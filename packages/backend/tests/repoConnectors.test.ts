import { convexTest } from "convex-test";
import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import { encryptValue } from "../convex/encryption";
import schema from "../convex/schema";
import {
  connectorMcpEntry as gatewayEntry,
  connectorUpstream,
} from "../convex/_connectors/launchEntry";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";

const TIMEOUT_MS = 30_000;
const ALICE = "clerk|repo-connectors-alice";
const BOB = "clerk|repo-connectors-bob";
const oauth = { token: "tok", source: "oauth" } as const;
const GATEWAY = { baseUrl: "https://eva.example", auth: "sandbox-jwt" };

/** The sandbox entry, with `url` swapped for the upstream Eva forwards to. */
function connectorMcpEntry(
  ...[provider, token, settings]: Parameters<typeof connectorUpstream>
) {
  const entry = gatewayEntry(provider, token, settings, GATEWAY);
  const upstream = connectorUpstream(provider, token, settings);
  return entry && upstream ? { ...entry, url: upstream.url } : null;
}

async function fixture() {
  const t = convexTest(schema, modules);
  const repoId = await t.run(async (ctx) => {
    const now = Date.now();
    const alice = await ctx.db.insert("users", { clerkId: ALICE });
    const bob = await ctx.db.insert("users", { clerkId: BOB });
    const teamId = await ctx.db.insert("teams", {
      name: "Evalucom",
      createdBy: alice,
      createdAt: now,
    });
    for (const userId of [alice, bob]) {
      await ctx.db.insert("teamMembers", {
        teamId,
        userId,
        role: "member",
        joinedAt: now,
      });
    }
    await ctx.db.insert("connectedAccounts", {
      userId: bob,
      provider: "sentry",
      actor: "user",
      accessToken: "cipher",
      accessTokenExpiresAt: now + 60_000,
      accountLabel: "bob@evalucom.co.uk",
      shared: true,
      createdAt: now,
      updatedAt: now,
    });
    return await ctx.db.insert("githubRepos", {
      owner: "evalucom",
      name: "carepulse-ts",
      installationId: 1,
      connectedBy: alice,
      teamId,
    });
  });
  return { t, repoId, alice: t.withIdentity({ subject: ALICE }) };
}

describe("connector launch entries", () => {
  test("the sandbox gets Eva's gateway, never the provider token", () => {
    expect(gatewayEntry("paper", oauth, [], GATEWAY)).toMatchObject({
      url: "https://eva.example/api/connector-mcp/paper",
      auth: "sandbox-jwt",
    });
    expect(connectorUpstream("paper", oauth, [])).toEqual({
      url: "https://mcp.paper.design",
      auth: "tok",
    });
  });

  test("defaults: Paper read-only proxy, Sentry and PostHog off", () => {
    expect(connectorMcpEntry("paper", oauth, [])).toMatchObject({
      url: "https://mcp.paper.design",
      readOnlyProxy: true,
    });
    expect(connectorMcpEntry("sentry", oauth, [])).toBeNull();
    expect(connectorMcpEntry("posthog", oauth, [])).toBeNull();
  });

  test("repo scope, writes and env keys shape the entry", () => {
    expect(
      connectorMcpEntry("sentry", oauth, [
        { provider: "sentry", enabled: true, scope: "evalucom/web" },
      ]),
    ).toMatchObject({
      url: "https://mcp.sentry.dev/mcp/evalucom/web",
      readOnlyProxy: true,
    });
    expect(
      connectorMcpEntry("sentry", oauth, [
        { provider: "sentry", enabled: true, allowWrites: true },
      ])?.readOnlyProxy,
    ).toBe(false);
    expect(
      connectorMcpEntry("posthog", oauth, [
        { provider: "posthog", enabled: true, scope: "123" },
      ]),
    ).toMatchObject({
      url: "https://mcp.posthog.com/mcp?readonly=true&project_id=123",
      readOnlyProxy: false,
    });
    expect(
      connectorMcpEntry("paper", oauth, [
        { provider: "paper", enabled: false },
      ]),
    ).toBeNull();
    expect(
      connectorMcpEntry("axiom", oauth, [{ provider: "axiom", enabled: true }]),
    ).toMatchObject({
      url: "https://mcp.axiom.co/mcp",
      readOnlyProxy: true,
      readTools: ["queryDataset", "queryMetrics"],
    });
    expect(
      connectorMcpEntry("vercel", oauth, [
        { provider: "vercel", enabled: true, scope: "evalucom/web" },
      ]),
    ).toMatchObject({
      url: "https://mcp.vercel.com/evalucom/web",
      readOnlyProxy: true,
    });
    const supabase = {
      provider: "supabase",
      enabled: true,
      scope: "abcdefghijklmnopqrst",
    } as const;
    expect(connectorMcpEntry("supabase", oauth, [supabase])).toMatchObject({
      url: "https://mcp.supabase.com/mcp?project_ref=abcdefghijklmnopqrst&read_only=true",
      readOnlyProxy: false,
    });
    expect(
      connectorMcpEntry("supabase", oauth, [{ ...supabase, allowWrites: true }])
        ?.url,
    ).toBe("https://mcp.supabase.com/mcp?project_ref=abcdefghijklmnopqrst");
    const envKey = { token: "key", source: "env" } as const;
    expect(connectorMcpEntry("supabase", envKey, [supabase])?.url).toContain(
      "read_only=true",
    );
    expect(connectorMcpEntry("linear", envKey, [])).not.toBeNull();
    expect(connectorMcpEntry("figma", envKey, [])).toBeNull();
  });
});

describe("repo connectors", () => {
  test(
    "a repo turns Sentry on with a scope and sees the teammate's shared sign-in",
    async () => {
      const { alice, repoId } = await fixture();
      await alice.mutation(api.connectedAccounts.setRepoConnector, {
        repoId,
        provider: "sentry",
        enabled: true,
        scope: " /evalucom/carepulse-web/ ",
      });
      const rows = await alice.query(api.connectedAccounts.listRepoConnectors, {
        repoId,
      });
      const sentry = rows.find((row) => row.status.provider === "sentry");
      expect(sentry).toMatchObject({
        enabled: true,
        readOnly: true,
        scope: "evalucom/carepulse-web",
        status: { source: "team", accountLabel: "bob@evalucom.co.uk" },
      });
    },
    TIMEOUT_MS,
  );

  test(
    "rejects a bad scope and writes on a read-only connector",
    async () => {
      const { alice, repoId } = await fixture();
      await expect(
        alice.mutation(api.connectedAccounts.setRepoConnector, {
          repoId,
          provider: "posthog",
          scope: "not-a-number",
        }),
      ).rejects.toThrow("Project ID");
      await expect(
        alice.mutation(api.connectedAccounts.setRepoConnector, {
          repoId,
          provider: "posthog",
          allowWrites: true,
        }),
      ).rejects.toThrow("writes cannot be changed");
    },
    TIMEOUT_MS,
  );
});

describe("sandbox launch env", () => {
  afterEach(() => {
    unstubAllEnvs();
    mock.restore();
  });

  test(
    "injects the repo's enabled connectors with a teammate's shared token",
    async () => {
      stubEnv("ENCRYPTION_KEY", "ab".repeat(32));
      const t = convexTest(schema, modules);
      const { alice, repoId } = await t.run(async (ctx) => {
        const now = Date.now();
        const alice = await ctx.db.insert("users", { clerkId: ALICE });
        const bob = await ctx.db.insert("users", { clerkId: BOB });
        const teamId = await ctx.db.insert("teams", {
          name: "Evalucom",
          createdBy: alice,
          createdAt: now,
        });
        for (const userId of [alice, bob]) {
          await ctx.db.insert("teamMembers", {
            teamId,
            userId,
            role: "member",
            joinedAt: now,
          });
        }
        for (const provider of ["sentry", "posthog", "paper"] as const) {
          await ctx.db.insert("connectedAccounts", {
            userId: bob,
            provider,
            actor: "user",
            accessToken: encryptValue(`bob-${provider}`),
            accessTokenExpiresAt: now + 60 * 60_000,
            shared: provider !== "paper",
            createdAt: now,
            updatedAt: now,
          });
        }
        const repoId = await ctx.db.insert("githubRepos", {
          owner: "evalucom",
          name: "carepulse-ts",
          installationId: 1,
          connectedBy: alice,
          teamId,
          connectors: [
            { provider: "sentry", enabled: true, scope: "evalucom/web" },
          ],
        });
        return { alice, repoId };
      });

      const env = await t.action(
        internal._connectors.resolve.resolveLaunchEnv,
        {
          userId: alice,
          repoId,
          gateway: GATEWAY,
        },
      );
      expect(JSON.parse(env.EVA_CONNECTOR_MCP ?? "[]")).toEqual([
        {
          name: "sentry",
          label: "Sentry",
          url: "https://eva.example/api/connector-mcp/sentry",
          auth: "sandbox-jwt",
          readOnlyProxy: true,
          readTools: [],
        },
      ]);
      expect(
        await t.action(internal._connectors.resolve.resolveGatewayTarget, {
          clerkUserId: ALICE,
          repoId,
          provider: "sentry",
          rejected: null,
        }),
      ).toEqual({
        url: "https://mcp.sentry.dev/mcp/evalucom/web",
        auth: "bob-sentry",
      });
    },
    TIMEOUT_MS,
  );

  test(
    "the gateway refreshes an expired Paper token, and one Paper rejected early",
    async () => {
      stubEnv("ENCRYPTION_KEY", "ab".repeat(32));
      stubEnv("CONVEX_SITE_URL", "https://eva.example");
      let issued = 0;
      spyOn(globalThis, "fetch").mockImplementation(() => {
        issued += 1;
        return Promise.resolve(
          Response.json({
            access_token: `paper-${issued}`,
            refresh_token: `refresh-${issued}`,
            expires_in: 300,
          }),
        );
      });
      const t = convexTest(schema, modules);
      const repoId = await t.run(async (ctx) => {
        const now = Date.now();
        const alice = await ctx.db.insert("users", { clerkId: ALICE });
        await ctx.db.insert("connectedAccounts", {
          userId: alice,
          provider: "paper",
          actor: "user",
          accessToken: encryptValue("paper-expired"),
          accessTokenExpiresAt: now - 1,
          refreshToken: encryptValue("refresh-0"),
          createdAt: now,
          updatedAt: now,
        });
        return await ctx.db.insert("githubRepos", {
          owner: "evalucom",
          name: "carepulse-ts",
          installationId: 1,
          connectedBy: alice,
        });
      });
      const target = (rejected: string | null) =>
        t.action(internal._connectors.resolve.resolveGatewayTarget, {
          clerkUserId: ALICE,
          repoId,
          provider: "paper",
          rejected,
        });

      expect((await target(null))?.auth).toBe("paper-1");
      expect((await target(null))?.auth).toBe("paper-1");
      expect((await target("paper-1"))?.auth).toBe("paper-2");
      expect(issued).toBe(2);
    },
    TIMEOUT_MS,
  );
});
