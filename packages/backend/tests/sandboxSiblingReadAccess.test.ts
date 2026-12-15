import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { decodeJwt, exportJWK, generateKeyPair } from "jose";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { listReadableSiblingRepos } from "../convex/_githubRepos/sandboxRead";
import { modules } from "./_helpers/convexModules";


const SECRET = "sandbox-secret-abc";
const SANDBOX_ID = "sbx_home";

async function fixture(options: {
  entity?: "session" | "task" | "project";
  siblingHidden?: boolean;
  siblingConnectedFalse?: boolean;
  siblingExcluded?: boolean;
  siblingOwnedByConnector?: boolean;
  ownerInTeam?: boolean;
}) {
  const entityKind = options.entity ?? "session";
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const ownerUserId = await ctx.db.insert("users", {
      clerkId: "clerk|sibling-read-owner",
    });
    const strangerUserId = await ctx.db.insert("users", {});

    const teamId = await ctx.db.insert("teams", {
      name: "Shared team",
      createdBy: strangerUserId,
      createdAt: now,
    });
    await ctx.db.insert("teamMembers", {
      teamId,
      userId: strangerUserId,
      role: "owner",
      joinedAt: now,
    });
    if (options.ownerInTeam !== false) {
      await ctx.db.insert("teamMembers", {
        teamId,
        userId: ownerUserId,
        role: "member",
        joinedAt: now,
      });
    }

    const homeRepoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      githubId: 111,
      connectedBy: ownerUserId,
    });
    const siblingRepoId = await ctx.db.insert("githubRepos", {
      owner: "AcmeOrg",
      name: "design-system",
      installationId: 2,
      githubId: 222,
      ...(options.siblingOwnedByConnector
        ? { connectedBy: ownerUserId }
        : { teamId }),
      ...(options.siblingHidden ? { hidden: true } : {}),
      ...(options.siblingConnectedFalse ? { connected: false } : {}),
      ...(options.siblingExcluded ? { sandboxReadExcluded: true } : {}),
    });

    await ctx.db.insert("sandboxGitCredentials", {
      sandboxId: SANDBOX_ID,
      installationId: 1,
      secret: SECRET,
      createdAt: now,
    });

    const owner =
      entityKind === "task"
        ? {
            kind: "task" as const,
            taskId: await ctx.db.insert("agentTasks", {
              repoId: homeRepoId,
              title: "Sibling read task",
              status: "in_progress",
              createdAt: now,
              updatedAt: now,
              createdBy: ownerUserId,
            }),
          }
        : entityKind === "project"
          ? {
              kind: "project" as const,
              projectId: await ctx.db.insert("projects", {
                repoId: homeRepoId,
                userId: ownerUserId,
                title: "Sibling read project",
                rawInput: "build it",
              }),
            }
          : {
              kind: "standalone" as const,
              taskId: await ctx.db.insert("agentTasks", {
                repoId: homeRepoId,
                title: "Sibling read session",
                status: "in_progress",
                createdAt: now,
                updatedAt: now,
                createdBy: ownerUserId,
              }),
            };
    const sessionId = await ctx.db.insert("sessions", {
      owner,
      repoId: homeRepoId,
      userId: ownerUserId,
      title: "Sibling read session",
      status: "active",
      sandboxId: SANDBOX_ID,
    });

    return { ownerUserId, homeRepoId, siblingRepoId, teamId, sessionId };
  });
  return { t, ids };
}

function resolve(
  t: Awaited<ReturnType<typeof fixture>>["t"],
  path?: string,
  secret: string = SECRET,
) {
  return t.query(internal.sandboxGitCredentials.resolveCredentialRequest, {
    secret,
    ...(path === undefined ? {} : { path }),
  });
}

describe("resolveCredentialRequest — home repository", () => {
  test("no path uses the home repository scope", async () => {
    const { t } = await fixture({});
    expect(await resolve(t)).toEqual({ kind: "home", installationId: 1, name: "eva" });
  });

  test("a launch ticket renews a short VM token only for the active session", async () => {
    const { t, ids } = await fixture({});
    const { privateKey } = await generateKeyPair("ES256", { extractable: true });
    const oldKey = process.env.SANDBOX_JWT_PRIVATE_KEY;
    try {
      process.env.SANDBOX_JWT_PRIVATE_KEY = JSON.stringify(await exportJWK(privateKey));
      const tokens = await t.action(internal.sandboxJwt.mintSandboxSessionTokens, {
        userId: ids.ownerUserId, repoId: ids.homeRepoId, enableMcp: false,
        session: { sandboxId: SANDBOX_ID, attempt: 0 },
        entityId: ids.sessionId, entityKind: "session", readOnlyGit: true,
      });
      const renewal = tokens.renewal;
      if (!renewal) throw new Error("Missing session renewal");
      const renewed = await t.action(api.sandboxJwt.renewVm, { renewal });
      for (const token of [tokens.sandboxToken, renewed]) {
        const claims = decodeJwt(token);
        expect(claims.exp).toBe((claims.iat ?? 0) + 900);
        expect(claims.sub).toBe("clerk|sibling-read-owner");
        expect(claims.evaReadOnlyGit).toBe(true);
      }
      await expect(t.action(api.sandboxJwt.renewVm, { renewal: renewed })).rejects.toThrow();
      await t.run(ctx => ctx.db.patch(ids.sessionId, { status: "closed" }));
      await expect(t.action(api.sandboxJwt.renewVm, { renewal })).rejects.toThrow("Sandbox session has ended");
    } finally {
      if (oldKey === undefined) delete process.env.SANDBOX_JWT_PRIVATE_KEY;
      else process.env.SANDBOX_JWT_PRIVATE_KEY = oldKey;
    }
  });

  test("session credentials stop working on a new attempt or stop", async () => {
    const { t, ids } = await fixture({});
    const args = {
      sessionId: ids.sessionId, repoId: ids.homeRepoId, sandboxId: SANDBOX_ID,
      attempt: 0, clerkId: "clerk|sibling-read-owner",
    };
    const access = internal.sandboxGitCredentials.activeSessionAccess;
    expect(await t.query(access, args)).toBe(true);
    expect(await t.query(access, { ...args, attempt: 1 })).toBe(false);
    await t.run(ctx => ctx.db.patch(ids.sessionId, { status: "closed" }));
    expect(await t.query(access, args)).toBe(false);
    expect((await resolve(t)).kind).toBe("denied");
  });

  test("losing access stops new home credentials", async () => {
    const { t, ids } = await fixture({});
    await t.run((ctx) => ctx.db.patch(ids.homeRepoId, { connectedBy: undefined }));
    expect((await resolve(t)).kind).toBe("denied");
  });

  test("a delayed stop cannot revoke a newer credential", async () => {
    const { t } = await fixture({});
    await t.mutation(internal.sandboxGitCredentials.deleteBySandboxId, {
      sandboxId: SANDBOX_ID,
      issuedBefore: 0,
    });
    expect((await resolve(t)).kind).toBe("home");
    await t.mutation(internal.sandboxGitCredentials.deleteBySandboxId, {
      sandboxId: SANDBOX_ID,
      issuedBefore: Date.now(),
    });
    expect((await resolve(t)).kind).toBe("denied");
  });

  test("empty path is treated as the home repository", async () => {
    const { t } = await fixture({});
    expect(await resolve(t, "")).toEqual({ kind: "home", installationId: 1, name: "eva" });
  });

  test.each([
    "vvedantb/eva",
    "vvedantb/eva.git",
    "/vvedantb/eva.git",
    "VVedantB/EVA.git",
  ])("path %s resolves to the home repository", async (path) => {
    const { t } = await fixture({});
    expect(await resolve(t, path)).toEqual({ kind: "home", installationId: 1, name: "eva" });
  });
});

describe("resolveCredentialRequest — sibling repositories", () => {
  test("team-shared sibling gets a scoped read token", async () => {
    const { t, ids } = await fixture({});
    expect(await resolve(t, "AcmeOrg/design-system.git")).toEqual({
      kind: "sibling",
      installationId: 2,
      owner: "AcmeOrg",
      name: "design-system",
      githubId: 222,
      sandboxId: SANDBOX_ID,
      userId: ids.ownerUserId,
    });
  });

  test("sibling the owner connected directly (no team) is readable", async () => {
    const { t } = await fixture({ siblingOwnedByConnector: true });
    const result = await resolve(t, "acmeorg/design-system");
    expect(result.kind).toBe("sibling");
  });

  test("sibling in a team the owner is not in is denied", async () => {
    const { t } = await fixture({ ownerInTeam: false });
    expect(await resolve(t, "AcmeOrg/design-system.git")).toEqual({
      kind: "denied",
      reason: "no access to AcmeOrg/design-system",
    });
  });

  test("sandboxReadExcluded on any app row denies the whole repository", async () => {
    const { t, ids } = await fixture({});
    await t.run(async (ctx) => {
      await ctx.db.insert("githubRepos", {
        owner: "AcmeOrg",
        name: "design-system",
        installationId: 2,
        githubId: 222,
        rootDirectory: "packages/tokens",
        teamId: ids.teamId,
        sandboxReadExcluded: true,
      });
    });
    expect(await resolve(t, "AcmeOrg/design-system.git")).toEqual({
      kind: "denied",
      reason: "no access to AcmeOrg/design-system",
    });
  });

  test("opt-out set on the requested row itself is denied", async () => {
    const { t } = await fixture({ siblingExcluded: true });
    expect((await resolve(t, "AcmeOrg/design-system")).kind).toBe("denied");
  });

  test("hidden-only sibling is denied", async () => {
    const { t } = await fixture({ siblingHidden: true });
    expect((await resolve(t, "AcmeOrg/design-system")).kind).toBe("denied");
  });

  test("disconnected-only sibling is denied", async () => {
    const { t } = await fixture({ siblingConnectedFalse: true });
    expect((await resolve(t, "AcmeOrg/design-system")).kind).toBe("denied");
  });

  test("a connected sibling row rescues a hidden parent row", async () => {
    const { t, ids } = await fixture({ siblingHidden: true });
    await t.run(async (ctx) => {
      await ctx.db.insert("githubRepos", {
        owner: "AcmeOrg",
        name: "design-system",
        installationId: 2,
        githubId: 222,
        rootDirectory: "packages/tokens",
        teamId: ids.teamId,
      });
    });
    expect((await resolve(t, "AcmeOrg/design-system")).kind).toBe("sibling");
  });

  test("a repository eva does not know is denied", async () => {
    const { t } = await fixture({});
    expect(await resolve(t, "someone/unknown.git")).toEqual({
      kind: "denied",
      reason: "no access to someone/unknown",
    });
  });

  test("an unknown secret is denied", async () => {
    const { t } = await fixture({});
    expect(await resolve(t, "AcmeOrg/design-system", "nope")).toEqual({
      kind: "denied",
      reason: "unknown secret",
    });
  });

});

describe("resolveCredentialRequest — sandboxes bound to no entity", () => {
  async function orphanFixture(options: { pinHome: boolean }) {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert("sandboxGitCredentials", {
        sandboxId: "sbx_orphan",
        installationId: 9,
        secret: SECRET,
        createdAt: Date.now(),
        ...(options.pinHome
          ? { repoOwner: "evalucom", repoName: "carepulse-ts" }
          : {}),
      });
    });
    return t;
  }

  test.each([
    "evalucom/carepulse-ts.git",
    "/Evalucom/CarePulse-TS.git",
    "evalucom/carepulse-ts",
  ])("pinned home repository %s gets a repository-scoped token", async (path) => {
    const t = await orphanFixture({ pinHome: true });
    expect(await resolve(t, path)).toEqual({ kind: "home", installationId: 9, name: "carepulse-ts" });
  });

  test("a pinned sandbox asking about another repo is still denied", async () => {
    const t = await orphanFixture({ pinHome: true });
    expect(await resolve(t, "AcmeOrg/design-system.git")).toEqual({
      kind: "denied",
      reason:
        "sandbox sbx_orphan not bound to an entity (asked for AcmeOrg/design-system)",
    });
  });

  test("a row written before the pin is denied for every path", async () => {
    const t = await orphanFixture({ pinHome: false });
    expect((await resolve(t, "evalucom/carepulse-ts.git")).kind).toBe(
      "denied",
    );
  });

  test("a first install pins the home repository on a new row", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.sandboxGitCredentials.upsertForSandbox, {
      sandboxId: "sbx_orphan",
      installationId: 9,
      secret: SECRET,
      repoOwner: "evalucom",
      repoName: "carepulse-ts",
    });
    expect(await resolve(t, "evalucom/carepulse-ts.git")).toEqual({
      kind: "home",
      name: "carepulse-ts",
      installationId: 9,
    });
  });

  test("reinstalling the helper backfills the pin on a legacy row", async () => {
    const t = await orphanFixture({ pinHome: false });
    await t.mutation(internal.sandboxGitCredentials.upsertForSandbox, {
      sandboxId: "sbx_orphan",
      installationId: 9,
      secret: "rotated-secret",
      repoOwner: "evalucom",
      repoName: "carepulse-ts",
    });

    expect(
      await resolve(t, "evalucom/carepulse-ts.git", "rotated-secret"),
    ).toEqual({ kind: "home", installationId: 9, name: "carepulse-ts" });
    expect(await resolve(t, "evalucom/carepulse-ts.git")).toEqual({
      kind: "denied",
      reason: "unknown secret",
    });
  });

  test("the pin does not bypass sibling checks on a bound sandbox", async () => {
    const { t, ids } = await fixture({ ownerInTeam: false });
    await t.run(async (ctx) => {
      const row = await ctx.db
        .query("sandboxGitCredentials")
        .withIndex("by_sandbox_id", (q) => q.eq("sandboxId", SANDBOX_ID))
        .unique();
      if (!row) throw new Error("fixture row missing");
      await ctx.db.patch(row._id, { repoOwner: "vvedantb", repoName: "eva" });
    });
    expect(ids.homeRepoId).toBeDefined();
    expect(await resolve(t, "vvedantb/eva.git")).toEqual({
      kind: "home",
      name: "eva",
      installationId: 1,
    });
    expect(await resolve(t, "AcmeOrg/design-system.git")).toEqual({
      kind: "denied",
      reason: "no access to AcmeOrg/design-system",
    });
  });
});

describe("resolveCredentialRequest — entity kinds", () => {
  test.each(["session", "task"] as const)(
    "sandbox bound via a %s's session resolves its owner",
    async (entity) => {
      const { t, ids } = await fixture({ entity });
      const result = await resolve(t, "AcmeOrg/design-system.git");
      expect(result).toMatchObject({
        kind: "sibling",
        installationId: 2,
        userId: ids.ownerUserId,
      });
    },
  );

  test("a project coordinator's sandbox only ever gets read-only tokens", async () => {
    const { t } = await fixture({ entity: "project" });
    expect(await resolve(t, "AcmeOrg/design-system.git")).toMatchObject({
      kind: "read_only",
      installationId: 2,
      owner: "AcmeOrg",
      name: "design-system",
    });
    expect(await resolve(t, undefined)).toMatchObject({ kind: "read_only" });
  });
});

describe("listReadableSiblingRepos", () => {
  test("dedupes app rows of one repository and drops the home repo", async () => {
    const { t, ids } = await fixture({});
    await t.run(async (ctx) => {
      await ctx.db.insert("githubRepos", {
        owner: "AcmeOrg",
        name: "design-system",
        installationId: 2,
        githubId: 222,
        rootDirectory: "packages/tokens",
        teamId: ids.teamId,
      });
      await ctx.db.insert("githubRepos", {
        owner: "vvedantb",
        name: "eva",
        installationId: 1,
        githubId: 111,
        rootDirectory: "packages/backend",
        connectedBy: ids.ownerUserId,
      });
    });

    const readable = await t.run(async (ctx) =>
      listReadableSiblingRepos(ctx.db, ids.ownerUserId, ids.homeRepoId),
    );
    expect(readable).toEqual([
      {
        owner: "AcmeOrg",
        name: "design-system",
        installationId: 2,
        githubId: 222,
      },
    ]);
  });

  test("sorts by owner/name", async () => {
    const { t, ids } = await fixture({});
    await t.run(async (ctx) => {
      await ctx.db.insert("githubRepos", {
        owner: "zeta",
        name: "tools",
        installationId: 3,
        teamId: ids.teamId,
      });
    });
    const readable = await t.run(async (ctx) =>
      listReadableSiblingRepos(ctx.db, ids.ownerUserId, ids.homeRepoId),
    );
    expect(readable.map((repo) => `${repo.owner}/${repo.name}`)).toEqual([
      "AcmeOrg/design-system",
      "zeta/tools",
    ]);
  });

  test("a repo the user cannot reach never appears", async () => {
    const { t, ids } = await fixture({});
    const strangerRepoId: Id<"githubRepos"> = await t.run(async (ctx) => {
      const strangerUserId = await ctx.db.insert("users", {});
      return await ctx.db.insert("githubRepos", {
        owner: "stranger",
        name: "private",
        installationId: 4,
        connectedBy: strangerUserId,
      });
    });
    const readable = await t.run(async (ctx) =>
      listReadableSiblingRepos(ctx.db, ids.ownerUserId, ids.homeRepoId),
    );
    expect(strangerRepoId).toBeDefined();
    expect(readable.some((repo) => repo.owner === "stranger")).toBe(false);
  });
});
