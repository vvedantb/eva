import { convexTest } from "convex-test";
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import { encryptValue } from "../convex/encryption";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";

const TIMEOUT_MS = 30_000;
const TOKEN = "team:acme|secret";

afterEach(() => {
  unstubAllEnvs();
  mock.restore();
});

function convexApi(seen: string[], refuse: () => boolean) {
  const deployment = (name: string, reference: string) => ({
    name,
    projectId: 7,
    reference,
    deploymentUrl: `https://${name}.convex.cloud`,
  });
  spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    seen.push(url.pathname);
    expect(new Headers(init?.headers).get("authorization")).toBe(
      `Bearer ${TOKEN}`,
    );
    if (refuse()) return new Response("revoked", { status: 401 });
    const page = (items: object[]) =>
      Response.json({ items, pagination: { hasMore: false } });
    if (url.pathname === "/v1/token_details") return Response.json({ teamId: 3 });
    if (url.pathname === "/v1/teams/3/projects") {
      return page([{ id: 7, name: "Shop" }]);
    }
    if (url.pathname === "/v1/teams/3/list_deployments") {
      const type = url.searchParams.get("deploymentType");
      if (type === "prod") return page([deployment("happy-otter-1", "production")]);
      if (type === "dev") return page([deployment("calm-cow-2", "dev/sam")]);
      return page([]);
    }
    if (url.pathname === "/v1/deployments/happy-otter-1/create_deploy_key") {
      return Response.json({ deployKey: "prod:happy-otter-1|secret" });
    }
    if (url.pathname === "/v1/teams/3/delete_access_token") {
      expect(JSON.parse(String(init?.body))).toEqual({ id: TOKEN });
      return new Response("");
    }
    return new Response("not found", { status: 404 });
  });
}

async function fixture() {
  stubEnv("ENCRYPTION_KEY", "ab".repeat(32));
  const t = convexTest(schema, modules);
  const ids = await t.run(async ({ db }) => {
    const now = Date.now();
    const owner = await db.insert("users", { clerkId: "clerk|owner" });
    const member = await db.insert("users", { clerkId: "clerk|member" });
    const teamId = await db.insert("teams", {
      name: "Acme",
      createdBy: owner,
      createdAt: now,
    });
    for (const [userId, role] of [
      [owner, "owner"],
      [member, "member"],
    ] as const) {
      await db.insert("teamMembers", { teamId, userId, role, joinedAt: now });
    }
    await db.insert("connectedAccounts", {
      userId: owner,
      teamId,
      provider: "convex",
      actor: "user",
      workspaceId: "3",
      accessToken: await encryptValue(TOKEN),
      accessTokenExpiresAt: now + 60 * 60 * 1000,
      createdAt: now,
      updatedAt: now,
    });
    const repoId = await db.insert("githubRepos", {
      owner: "acme",
      name: "shop",
      installationId: 1,
      connectedBy: member,
      teamId,
    });
    return { owner, teamId, repoId };
  });
  return {
    t,
    ...ids,
    owner: t.withIdentity({ subject: "clerk|owner" }),
    member: t.withIdentity({ subject: "clerk|member" }),
    credentials: (environment: "prod" | "staging") =>
      t.action(internal.mcp.nodeActions.getRepoConvexCredentials, {
        repoId: ids.repoId,
        userId: ids.owner,
        environment,
      }),
  };
}

test(
  "an owner's pick supplies the data tools' credentials; members cannot pick",
  async () => {
    const seen: string[] = [];
    convexApi(seen, () => false);
    const { owner, member, teamId, repoId, credentials } = await fixture();
    const pick = { repoId, environment: "prod", name: "happy-otter-1" } as const;

    await expect(
      member.action(api.convexDeployments.pick, pick),
    ).rejects.toThrow("Only team owners");
    await expect(
      member.action(api.convexDeployments.listOptions, { repoId }),
    ).rejects.toThrow("Only team owners");
    expect(seen).toEqual([]);

    expect(
      await owner.action(api.convexDeployments.listOptions, { repoId }),
    ).toEqual([
      { name: "calm-cow-2", label: "Shop · dev/sam" },
      { name: "happy-otter-1", label: "Shop · production" },
    ]);
    await expect(
      owner.action(api.convexDeployments.pick, { ...pick, name: "other-team-9" }),
    ).rejects.toThrow("not found");
    await owner.action(api.convexDeployments.pick, pick);
    expect(await credentials("prod")).toEqual({
      convexUrl: "https://happy-otter-1.convex.cloud",
      deployKey: "prod:happy-otter-1|secret",
    });
    expect(await credentials("staging")).toBeNull();

    await owner.action(api.connectedAccounts.disconnect, {
      provider: "convex",
      teamId,
    });
    expect(seen.at(-1)).toBe("/v1/teams/3/delete_access_token");
    expect(await credentials("prod")).toBeNull();
  },
  TIMEOUT_MS,
);

test(
  "a token Convex refuses marks the connection Reconnect",
  async () => {
    let revoked = false;
    convexApi([], () => revoked);
    const { owner, teamId, repoId } = await fixture();
    revoked = true;
    await expect(
      owner.action(api.convexDeployments.listOptions, { repoId }),
    ).rejects.toThrow("401");
    const team = await owner.query(api.connectedAccounts.listTeamConnections, {
      teamId,
    });
    expect(
      team?.statuses.find((status) => status.provider === "convex"),
    ).toMatchObject({ source: "oauth", needsReconnect: true });
  },
  TIMEOUT_MS,
);

test(
  "a pick from another Convex team gives way to the pasted key, and returns with its team",
  async () => {
    convexApi([], () => false);
    const { t, owner, repoId, credentials } = await fixture();
    await owner.action(api.convexDeployments.pick, {
      repoId,
      environment: "prod",
      name: "happy-otter-1",
    });
    await t.run(({ db }) =>
      db.insert("repoEnvVars", {
        repoId,
        vars: [
          { key: "PROD_CONVEX_URL", value: "https://pasted-key-3.convex.cloud" },
          { key: "PROD_CONVEX_DEPLOY_KEY", value: "pasted" },
        ],
        updatedAt: Date.now(),
      }),
    );
    const connectTo = (workspaceId: string) =>
      t.run(async ({ db }) => {
        const row = await db.query("connectedAccounts").first();
        if (!row) throw new Error("no connection");
        await db.patch(row._id, { workspaceId });
      });

    await connectTo("99");
    expect(
      (await owner.query(api.convexDeployments.forRepo, { repoId }))?.picked,
    ).toEqual({});
    expect(await credentials("prod")).toEqual({
      convexUrl: "https://pasted-key-3.convex.cloud",
      deployKey: "pasted",
    });

    await connectTo("3");
    expect((await credentials("prod"))?.convexUrl).toBe(
      "https://happy-otter-1.convex.cloud",
    );
  },
  TIMEOUT_MS,
);

test(
  "signing in records which Convex team was connected",
  async () => {
    stubEnv("ENCRYPTION_KEY", "ab".repeat(32));
    stubEnv("CONVEX_SITE_URL", "https://eva.example");
    stubEnv("CONVEX_OAUTH_CLIENT_ID", "client");
    stubEnv("CONVEX_OAUTH_CLIENT_SECRET", "secret");
    const { t, teamId } = await fixture();
    spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      String(input).endsWith("/oauth/token")
        ? Response.json({ access_token: TOKEN })
        : Response.json({ teamId: 42 }),
    );
    const userId = await t.run(async ({ db }) => {
      const team = await db.get(teamId);
      if (!team) throw new Error("no team");
      return team.createdBy;
    });
    await t.action(internal._connectors.oauth.completeAuthorization, {
      userId,
      teamId,
      provider: "convex",
      actor: "user",
      code: "code",
      redirectUri: "https://eva.example/api/connectors/oauth/callback",
      codeVerifier: "verifier",
    });
    const row = await t.run(({ db }) => db.query("connectedAccounts").first());
    expect(row?.workspaceId).toBe("42");
  },
  TIMEOUT_MS,
);
