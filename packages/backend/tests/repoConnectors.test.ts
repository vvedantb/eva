import { convexTest, type TestConvex } from "convex-test";
import { SignJWT } from "jose";
import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import { encryptValue } from "../convex/encryption";
import schema from "../convex/schema";
import type { Id } from "../convex/_generated/dataModel";
import type { MutationCtx } from "../convex/_generated/server";
import {
  connectorMcpEntry as gatewayEntry,
  connectorUpstream,
} from "../convex/_connectors/launchEntry";
import {
  filterToolsList,
  isReadTool,
  parseRpcBody,
  parseUpstreamBody,
} from "../convex/_connectors/readOnlyGate";
import { resolveGatewayTarget } from "../convex/_connectors/resolve";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";

const TIMEOUT_MS = 30_000;
const ALICE = "clerk|repo-connectors-alice";
const BOB = "clerk|repo-connectors-bob";
const oauth = { token: "tok", source: "oauth" } as const;
const GATEWAY = { baseUrl: "https://eva.example", auth: "sandbox-jwt" };

function actionCtx({ query, action }: Pick<TestConvex<typeof schema>, "query" | "action">) {
  return { runQuery: query, runAction: action };
}

function connectorMcpEntry(
  ...[provider, token, settings]: Parameters<typeof connectorUpstream>
) {
  const entry = gatewayEntry(provider, token, settings, GATEWAY);
  const upstream = connectorUpstream(provider, token, settings);
  return entry && upstream
    ? {
        ...entry,
        url: upstream.url,
        readOnlyProxy: upstream.readTools !== null,
        readTools: upstream.readTools ?? [],
      }
    : null;
}

async function ownTeam(ctx: MutationCtx, userId: Id<"users">) {
  const teamId = await ctx.db.insert("teams", {
    name: "Evalucom",
    createdBy: userId,
    createdAt: Date.now(),
  });
  await ctx.db.insert("teamMembers", {
    teamId,
    userId,
    role: "owner",
    joinedAt: Date.now(),
  });
  return teamId;
}

async function fixture() {
  const t = convexTest(schema, modules);
  const { repoId, teamId } = await t.run(async (ctx) => {
    const now = Date.now();
    const alice = await ctx.db.insert("users", { clerkId: ALICE });
    const bob = await ctx.db.insert("users", { clerkId: BOB });
    const teamId = await ctx.db.insert("teams", {
      name: "Evalucom",
      createdBy: bob,
      createdAt: now,
    });
    for (const [userId, role] of [
      [alice, "member"],
      [bob, "owner"],
    ] as const) {
      await ctx.db.insert("teamMembers", {
        teamId,
        userId,
        role,
        joinedAt: now,
      });
    }
    const sentry = {
      provider: "sentry",
      actor: "user",
      accessToken: "cipher",
      accessTokenExpiresAt: now + 60_000,
      createdAt: now,
      updatedAt: now,
    } as const;
    await ctx.db.insert("connectedAccounts", {
      ...sentry,
      userId: bob,
      teamId,
      accountLabel: "ops@evalucom.co.uk",
    });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "evalucom",
      name: "carepulse-ts",
      installationId: 1,
      connectedBy: alice,
      teamId,
    });
    return { repoId, teamId };
  });
  return {
    t,
    repoId,
    teamId,
    alice: t.withIdentity({ subject: ALICE }),
    bob: t.withIdentity({ subject: BOB }),
  };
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
      readTools: [],
    });
  });

  test("defaults: any connector with a sign-in is on and read-only", () => {
    expect(connectorMcpEntry("paper", oauth, [])).toMatchObject({
      url: "https://mcp.paper.design",
      readOnlyProxy: true,
    });
    expect(connectorMcpEntry("sentry", oauth, [])).toMatchObject({
      url: "https://mcp.sentry.dev/mcp",
      readOnlyProxy: true,
    });
  });

  test("repo scope, writes and env keys shape the entry", () => {
    expect(
      connectorMcpEntry("sentry", oauth, [
        { provider: "sentry", scope: "evalucom/web" },
      ]),
    ).toMatchObject({
      url: "https://mcp.sentry.dev/mcp/evalucom/web",
      readOnlyProxy: true,
    });
    expect(
      connectorMcpEntry("sentry", oauth, [
        { provider: "sentry", allowWrites: true },
      ])?.readOnlyProxy,
    ).toBe(false);
    expect(
      connectorMcpEntry("posthog", oauth, [
        { provider: "posthog", scope: "123" },
      ]),
    ).toMatchObject({
      url: "https://mcp.posthog.com/mcp?readonly=true&project_id=123",
      readOnlyProxy: false,
    });
    expect(
      connectorMcpEntry("axiom", oauth, [{ provider: "axiom" }]),
    ).toMatchObject({
      url: "https://mcp.axiom.co/mcp",
      readOnlyProxy: true,
      readTools: ["queryDataset", "queryMetrics"],
    });
    expect(
      connectorMcpEntry("vercel", oauth, [
        { provider: "vercel", scope: "evalucom/web" },
      ]),
    ).toMatchObject({
      url: "https://mcp.vercel.com/evalucom/web",
      readOnlyProxy: true,
    });
    const supabase = {
      provider: "supabase",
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

describe("read-only gate", () => {
  test("hides and blocks tools not marked or listed as reads", () => {
    const tools = [
      { name: "get_file", annotations: { readOnlyHint: true } },
      { name: "create_file", annotations: { readOnlyHint: false } },
      { name: "rename_file" },
      { name: "queryDataset", annotations: { readOnlyHint: false } },
    ];
    const sse = `event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: 1, result: { tools } })}\n\n`;
    const [reply] = parseUpstreamBody("text/event-stream", sse);
    expect(
      filterToolsList(reply, ["queryDataset"]).result?.tools?.map((t) => t.name),
    ).toEqual(["get_file", "queryDataset"]);
    expect(isReadTool({ name: "rename_file" }, [])).toBe(false);
    expect(parseRpcBody('[{"jsonrpc":"2.0","id":1,"method":"tools/call"}]')).toMatchObject({
      batch: true,
      messages: [{ method: "tools/call" }],
    });
  });
});

describe("repo connectors", () => {
  test(
    "the team owner allows Sentry writes for all apps; an app sets its project",
    async () => {
      const { t, alice, bob, repoId, teamId } = await fixture();
      await expect(
        alice.mutation(api.connectedAccounts.setTeamConnectorWrites, {
          teamId,
          provider: "sentry",
          allowWrites: true,
        }),
      ).rejects.toThrow("Only team owners");
      await bob.mutation(api.connectedAccounts.setTeamConnectorWrites, {
        teamId,
        provider: "sentry",
        allowWrites: true,
      });
      await alice.mutation(api.connectedAccounts.setRepoConnectorScope, {
        repoId,
        provider: "sentry",
        scope: " /evalucom/carepulse-web/ ",
      });
      const repo = await t.run((ctx) => ctx.db.get(repoId));
      expect(repo?.connectors).toEqual([
        { provider: "sentry", scope: "evalucom/carepulse-web" },
      ]);
      const rows = await alice.query(api.connectedAccounts.listRepoConnectors, {
        repoId,
      });
      const sentry = rows.find((row) => row.status.provider === "sentry");
      expect(sentry).toMatchObject({
        readOnly: false,
        scope: "evalucom/carepulse-web",
        status: {
          source: "oauth",
        },
      });
    },
    TIMEOUT_MS,
  );

  test(
    "only team owners connect or disconnect a team; members see its connections",
    async () => {
      stubEnv("CONVEX_SITE_URL", "https://eva.example");
      const { alice, bob, teamId } = await fixture();
      await expect(
        alice.mutation(api.connectedAccounts.startOAuth, {
          provider: "sentry",
          teamId,
        }),
      ).rejects.toThrow("Only team owners");
      await expect(
        alice.action(api.connectedAccounts.disconnect, {
          provider: "sentry",
          teamId,
        }),
      ).rejects.toThrow("Only team owners");
      expect(
        await bob.mutation(api.connectedAccounts.startOAuth, {
          provider: "sentry",
          teamId,
          returnPath: `/teams/${teamId}/connections`,
        }),
      ).toStartWith("https://mcp.sentry.dev/oauth/authorize?");
      const seen = await alice.query(
        api.connectedAccounts.listTeamConnections,
        { teamId },
      );
      expect(seen?.canManage).toBe(false);
      expect(
        seen?.statuses.find((status) => status.provider === "sentry"),
      ).toMatchObject({ source: "oauth" });
      unstubAllEnvs();
    },
    TIMEOUT_MS,
  );

  test(
    "rejects a bad scope and writes on a read-only connector",
    async () => {
      const { alice, bob, repoId, teamId } = await fixture();
      await expect(
        alice.mutation(api.connectedAccounts.setRepoConnectorScope, {
          repoId,
          provider: "posthog",
          scope: "not-a-number",
        }),
      ).rejects.toThrow("Project ID");
      await expect(
        bob.mutation(api.connectedAccounts.setTeamConnectorWrites, {
          teamId,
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
    "no OAuth token enters the sandbox, so none can expire there",
    async () => {
      stubEnv("ENCRYPTION_KEY", "ab".repeat(32));
      const t = convexTest(schema, modules);
      const { repoId } = await t.run(async (ctx) => {
        const now = Date.now();
        const alice = await ctx.db.insert("users", { clerkId: ALICE });
        const teamId = await ownTeam(ctx, alice);
        for (const provider of ["linear", "paper"] as const) {
          await ctx.db.insert("connectedAccounts", {
            userId: alice,
            teamId,
            provider,
            actor: "user",
            accessToken: await encryptValue(`oauth-${provider}`),
            accessTokenExpiresAt: now + 5 * 60_000,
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
        });
        return { repoId };
      });

      const env = await t.action(internal._connectors.resolve.resolveLaunchEnv, {
        repoId,
        gateway: GATEWAY,
      });
      expect(Object.keys(env)).toEqual(["EVA_CONNECTOR_MCP"]);
      expect(JSON.stringify(env)).not.toContain("oauth-");
      expect(
        JSON.parse(env.EVA_CONNECTOR_MCP ?? "[]").map(
          (entry: { name: string }) => entry.name,
        ),
      ).toEqual(["linear", "paper"]);
    },
    TIMEOUT_MS,
  );

  test(
    "uses the repo team's connection, never another team's or a legacy personal sign-in",
    async () => {
      stubEnv("ENCRYPTION_KEY", "ab".repeat(32));
      const t = convexTest(schema, modules);
      const repoId = await t.run(async (ctx) => {
        const now = Date.now();
        const alice = await ctx.db.insert("users", { clerkId: ALICE });
        const bob = await ctx.db.insert("users", { clerkId: BOB });
        const teamId = await ctx.db.insert("teams", {
          name: "Evalucom",
          createdBy: alice,
          createdAt: now,
          connectors: [
            { provider: "sentry" },
            { provider: "posthog" },
          ],
        });
        for (const userId of [alice, bob]) {
          await ctx.db.insert("teamMembers", {
            teamId,
            userId,
            role: "member",
            joinedAt: now,
          });
        }
        const otherTeamId = await ctx.db.insert("teams", {
          name: "Side project",
          createdBy: alice,
          createdAt: now,
        });
        const token = async (value: string) => ({
          actor: "user" as const,
          accessToken: await encryptValue(value),
          accessTokenExpiresAt: now + 60 * 60_000,
          createdAt: now,
          updatedAt: now,
        });
        await ctx.db.insert("connectedAccounts", {
          ...(await token("evalucom-sentry")),
          userId: bob,
          teamId,
          provider: "sentry",
        });
        await ctx.db.insert("connectedAccounts", {
          ...(await token("side-posthog")),
          userId: alice,
          teamId: otherTeamId,
          provider: "posthog",
        });
        const repoId = await ctx.db.insert("githubRepos", {
          owner: "evalucom",
          name: "carepulse-ts",
          installationId: 1,
          connectedBy: alice,
          teamId,
          connectors: [{ provider: "sentry", scope: "evalucom/web" }],
        });
        return repoId;
      });

      const env = await t.action(
        internal._connectors.resolve.resolveLaunchEnv,
        {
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
        },
      ]);
      expect(
        await resolveGatewayTarget(actionCtx(t), {
          clerkUserId: ALICE,
          repoId,
          provider: "sentry",
          rejected: null,
        }),
      ).toEqual({
        url: "https://mcp.sentry.dev/mcp/evalucom/web",
        auth: "evalucom-sentry",
        readTools: [],
      });
    },
    TIMEOUT_MS,
  );

  test(
    "the gateway hides and blocks Paper write tools and forwards reads with the live token",
    async () => {
      stubEnv("ENCRYPTION_KEY", "ab".repeat(32));
      stubEnv("MCP_INTERNAL_SECRET", "internal-secret");
      const upstreamCalls: { body: string; auth: string | null }[] = [];
      const tools = [
        { name: "get_screenshot", annotations: { readOnlyHint: true } },
        { name: "write_html", annotations: { readOnlyHint: false } },
      ];
      spyOn(globalThis, "fetch").mockImplementation((_url, init) => {
        const body = String(init?.body ?? "");
        upstreamCalls.push({
          body,
          auth: new Headers(init?.headers).get("authorization"),
        });
        const { id, method } = JSON.parse(body);
        const result =
          method === "tools/list" ? { tools } : { content: [{ type: "text", text: "ok" }] };
        return Promise.resolve(
          new Response(
            `event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id, result })}\n\n`,
            { headers: { "content-type": "text/event-stream" } },
          ),
        );
      });
      const t = convexTest(schema, modules);
      const repoId = await t.run(async (ctx) => {
        const now = Date.now();
        const alice = await ctx.db.insert("users", { clerkId: ALICE });
        const teamId = await ownTeam(ctx, alice);
        await ctx.db.insert("connectedAccounts", {
          userId: alice,
          teamId,
          provider: "paper",
          actor: "user",
          accessToken: await encryptValue("paper-live"),
          accessTokenExpiresAt: now + 5 * 60_000,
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
      const jwt = await new SignJWT({ repoId: String(repoId) })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(ALICE)
        .setIssuer("eva")
        .setAudience("mcp-internal")
        .setExpirationTime("1h")
        .sign(new TextEncoder().encode("internal-secret"));
      const call = (message: object) =>
        t.fetch("/api/connector-mcp/paper", {
          method: "POST",
          headers: {
            authorization: `Bearer ${jwt}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ jsonrpc: "2.0", ...message }),
        });

      const listed = await (await call({ id: 1, method: "tools/list" })).json();
      expect(listed.result.tools.map((tool: { name: string }) => tool.name)).toEqual([
        "get_screenshot",
      ]);
      const blocked = await (
        await call({ id: 2, method: "tools/call", params: { name: "write_html" } })
      ).json();
      expect(blocked.result.isError).toBe(true);
      const read = await call({
        id: 3,
        method: "tools/call",
        params: { name: "get_screenshot" },
      });
      expect(await read.text()).toContain('"text":"ok"');
      expect(upstreamCalls.some((c) => c.body.includes("write_html"))).toBe(false);
      expect(upstreamCalls.every((c) => c.auth === "Bearer paper-live")).toBe(true);
      expect((await t.fetch("/api/connector-mcp/paper", { method: "POST" })).status).toBe(401);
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
        const teamId = await ownTeam(ctx, alice);
        await ctx.db.insert("connectedAccounts", {
          userId: alice,
          teamId,
          provider: "paper",
          actor: "user",
          accessToken: await encryptValue("paper-expired"),
          accessTokenExpiresAt: now - 1,
          refreshToken: await encryptValue("refresh-0"),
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
      const target = (rejected: string | null) =>
        resolveGatewayTarget(actionCtx(t), {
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

describe("sign-in lifecycle", () => {
  afterEach(() => {
    unstubAllEnvs();
    mock.restore();
  });

  async function expiredPaper() {
    stubEnv("ENCRYPTION_KEY", "ab".repeat(32));
    stubEnv("CONVEX_SITE_URL", "https://eva.example");
    const t = convexTest(schema, modules);
    const { rowId, repoId, teamId } = await t.run(async (ctx) => {
      const now = Date.now();
      const userId = await ctx.db.insert("users", { clerkId: ALICE });
      const teamId = await ownTeam(ctx, userId);
      const rowId = await ctx.db.insert("connectedAccounts", {
        userId,
        teamId,
        provider: "paper",
        actor: "user",
        accessToken: await encryptValue("paper-expired"),
        accessTokenExpiresAt: now - 1,
        refreshToken: await encryptValue("refresh-0"),
        createdAt: now,
        updatedAt: now,
      });
      const repoId = await ctx.db.insert("githubRepos", {
        owner: "evalucom",
        name: "carepulse-ts",
        installationId: 1,
        connectedBy: userId,
        teamId,
      });
      return { rowId, repoId, teamId };
    });
    const resolve = () =>
      resolveGatewayTarget(actionCtx(t), {
        clerkUserId: ALICE,
        repoId,
        provider: "paper",
        rejected: null,
      });
    const paperStatus = async () =>
      (
        await t.withIdentity({ subject: ALICE }).query(
          api.connectedAccounts.listTeamConnections,
          { teamId },
        )
      )?.statuses.find((row) => row.provider === "paper");
    return { t, rowId, resolve, paperStatus };
  }

  test(
    "a disconnect during a refresh is not undone by the refresh",
    async () => {
      const { t, rowId, resolve } = await expiredPaper();
      spyOn(globalThis, "fetch").mockImplementation(async () => {
        await t.run((ctx) => ctx.db.delete(rowId));
        return Response.json({ access_token: "paper-1", expires_in: 300 });
      });
      expect(await resolve()).toBeNull();
      expect(
        await t.run((ctx) => ctx.db.query("connectedAccounts").collect()),
      ).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "a refused refresh shows Reconnect needed and is not retried",
    async () => {
      const { resolve, paperStatus } = await expiredPaper();
      const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(() =>
        Promise.resolve(
          Response.json({ error: "invalid_grant" }, { status: 400 }),
        ),
      );
      expect(await resolve()).toBeNull();
      expect(await resolve()).toBeNull();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(await paperStatus()).toMatchObject({
        source: "oauth",
        needsReconnect: true,
      });
    },
    TIMEOUT_MS,
  );

  test(
    "GitHub sign-in: a token with no expiry stays live, and an error sent as HTTP 200 needs a reconnect",
    async () => {
      stubEnv("ENCRYPTION_KEY", "ab".repeat(32));
      stubEnv("CONVEX_SITE_URL", "https://eva.example");
      stubEnv("GITHUB_CLIENT_ID", "gh-client");
      stubEnv("GITHUB_CLIENT_SECRET", "gh-secret");
      const { t, bob, repoId, teamId } = await fixture();
      const userId = await t.run(async (ctx) => {
        const team = await ctx.db.get(teamId);
        if (!team) throw new Error("no team");
        return team.createdBy;
      });
      const github = async () =>
        (
          await bob.query(api.connectedAccounts.listTeamConnections, { teamId })
        )?.statuses.find((row) => row.provider === "github");
      const signIn = () =>
        t.action(internal._connectors.oauth.completeAuthorization, {
          userId,
          teamId,
          provider: "github",
          actor: "user",
          code: "code",
          redirectUri: "https://eva.example/api/connectors/oauth/callback",
          codeVerifier: "verifier",
        });
      const target = () =>
        resolveGatewayTarget(actionCtx(t), {
          clerkUserId: BOB,
          repoId,
          provider: "github",
          rejected: null,
        });
      const reply = (body: object) =>
        spyOn(globalThis, "fetch").mockImplementation((_url, init) => {
          expect(new Headers(init?.headers).get("accept")).toBe(
            "application/json",
          );
          expect(
            new URLSearchParams(String(init?.body)).get("client_secret"),
          ).toBe("gh-secret");
          return Promise.resolve(Response.json(body));
        });
      const setExpiry = (accessTokenExpiresAt: number) =>
        t.run(async (ctx) => {
          const rows = await ctx.db.query("connectedAccounts").collect();
          const row = rows.find((entry) => entry.provider === "github");
          if (!row) throw new Error("no GitHub connection");
          await ctx.db.patch(row._id, { accessTokenExpiresAt });
          return row.accessTokenExpiresAt;
        });

      reply({ access_token: "ghu-1", token_type: "bearer", scope: "" });
      await signIn();
      expect(await target()).toEqual({
        url: "https://api.githubcopilot.com/mcp/",
        auth: "ghu-1",
        readTools: [],
      });
      expect(await setExpiry(0)).toBeGreaterThan(
        Date.now() + 365 * 24 * 60 * 60_000,
      );

      reply({
        access_token: "ghu-2",
        refresh_token: "ghr-2",
        expires_in: 28_800,
      });
      await signIn();
      await setExpiry(0);
      reply({ error: "bad_refresh_token" });
      expect(await target()).toBeNull();
      expect(await github()).toMatchObject({ needsReconnect: true });
    },
    TIMEOUT_MS,
  );

  test(
    "an unrelated edit during a refresh does not discard the new token",
    async () => {
      const { t, rowId, resolve } = await expiredPaper();
      spyOn(globalThis, "fetch").mockImplementation(async () => {
        await t.run((ctx) =>
          ctx.db.patch(rowId, {
            workspaceName: "Evalucom",
            updatedAt: Date.now() + 1,
          }),
        );
        return Response.json({
          access_token: "paper-1",
          refresh_token: "refresh-1",
          expires_in: 300,
        });
      });
      expect((await resolve())?.auth).toBe("paper-1");
      expect(await t.run((ctx) => ctx.db.get(rowId))).toMatchObject({
        workspaceName: "Evalucom",
        status: "active",
      });
    },
    TIMEOUT_MS,
  );
});
