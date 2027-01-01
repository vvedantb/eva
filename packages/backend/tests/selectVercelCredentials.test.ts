import { describe, expect, test } from "bun:test";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import {
  presentEnv,
  selectVercelCredentials,
} from "../convex/_envVars/vercelCredentials";

const webVars = {
  VERCEL_TOKEN: "tok_web",
  VERCEL_TEAM_ID: "team_web",
  VERCEL_PROJECT_ID: "prj_web",
};

const eprocVars = {
  VERCEL_PROJECT_ID: "prj_eproc",
};

const teamTokenVars = {
  VERCEL_TOKEN: "tok_team",
  VERCEL_TEAM_ID: "team_shared",
};

test("sandbox settings return only provider credentials, with repo entries last", async () => {
  const t = convexTest(schema, modules);
  const repoId = await t.run(async ({ db }) => {
    const createdBy = await db.insert("users", {});
    const teamId = await db.insert("teams", { name: "test", createdBy, createdAt: 0 });
    const id = await db.insert("githubRepos", {
      teamId, owner: "example", name: "app", installationId: 1, rootDirectory: "web",
    });
    await db.insert("teamEnvVars", {
      teamId, updatedAt: 0,
      vars: [
        { key: "VERCEL_TOKEN", value: "team" },
        { key: "UNRELATED", value: "excluded" },
      ],
    });
    await db.insert("repoEnvVars", {
      repoId: id, updatedAt: 0,
      vars: [
        { key: "VERCEL_TOKEN", value: "local" },
        { key: "BOAT_API_KEY", value: "provider", sandboxExclude: true },
        { key: "OTHER", value: "excluded", seedOnly: true },
      ],
    });
    return id;
  });
  const settings = await t.query(internal.githubRepos.getSandboxSettings, { repoId });
  expect(settings.rootDirectory).toBe("web");
  expect(settings.entries).toEqual([
    { key: "VERCEL_TOKEN", value: "team" },
    { key: "VERCEL_TOKEN", value: "local" },
    { key: "BOAT_API_KEY", value: "provider" },
  ]);
  const page = await t.query(internal.githubRepos.visibleSandboxApps, { cursor: null });
  expect(page.apps).toEqual([{ repoId, settings }]);
});

test("backfilled sweeps fit a budget smaller than the combined environment", async () => {
  const t = convexTest({ schema, modules, transactionLimits: { bytesRead: 60_000 } });
  await t.run(async ({ db }) => {
    const createdBy = await db.insert("users", {});
    const teamId = await db.insert("teams", { name: "team", createdBy, createdAt: 0 });
    const repoId = await db.insert("githubRepos", { teamId, owner: "example", name: "app", installationId: 1 });
    const extra = { key: "UNRELATED", value: "x".repeat(35_000) };
    await db.insert("repoEnvVars", { repoId, updatedAt: 0, vars: [extra, { key: "VERCEL_PROJECT_ID", value: "web" }] });
    await db.insert("teamEnvVars", { teamId, updatedAt: 0, vars: [extra, { key: "VERCEL_TOKEN", value: "team" }] });
  });
  const sweep = () => t.query(internal.githubRepos.visibleSandboxApps, { cursor: null });
  await expect(sweep()).rejects.toThrow("Read too much data");
  await t.mutation(internal.migrations.backfillSandboxProviderVars, { table: "repoEnvVars" });
  await t.mutation(internal.migrations.backfillSandboxProviderVars, { table: "teamEnvVars" });
  expect((await sweep()).apps[0]?.settings.entries.map(row => row.value)).toEqual(["team", "web"]);
});

test("usage and MCP checks read only key presence and track team overrides and removal", async () => {
  const t = convexTest({ schema, modules, transactionLimits: { bytesRead: 60_000 } });
  const key = "CLAUDE_CODE_OAUTH_TOKEN";
  const { userId, repoId, teamId } = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: "owner" });
    const teamId = await db.insert("teams", { name: "team", createdBy: userId, createdAt: 0 });
    await db.insert("teamMembers", { teamId, userId, role: "owner", joinedAt: 0 });
    const first = await db.insert("githubRepos", { owner: "example", name: "first", teamId, installationId: 1 });
    const repoId = await db.insert("githubRepos", { owner: "example", name: "app", teamId, installationId: 1 });
    const extra = { key: "UNRELATED", value: "x".repeat(24_000) };
    await db.insert("teamEnvVars", { teamId, updatedAt: 0, vars: [extra] });
    await db.insert("repoEnvVars", { repoId: first, updatedAt: 0, vars: [extra] });
    await db.insert("repoEnvVars", { repoId, updatedAt: 0, vars: [
      extra, { key, value: "repo-token" }, { key: "POSTGRES_READ_REPLICA_URL", value: "local" },
    ] });
    return { userId, repoId, teamId };
  });
  const targets = () => t.query(internal.usageLimits.listRefreshTargetsInternal, { userId });
  const discovery = async (envKey: string) =>
    (await t.query(internal.mcp.queries.listUserRepos, { userId, envKey })).filter(repo => repo.hasEnvVar);
  await expect(targets()).rejects.toThrow("Read too much data");
  await expect(discovery("POSTGRES_READ_REPLICA_URL")).rejects.toThrow("Read too much data");
  for (const table of ["teamEnvVars", "repoEnvVars"] as const) {
    await t.mutation(internal.migrations.backfillSandboxProviderVars, { table });
  }
  const owner = t.withIdentity({ subject: "owner" });
  expect(await targets()).toEqual([{ teamId, tokenRepoId: repoId, accountLabel: "team" }]);
  expect(await owner.query(api.usageLimits.getForViewer, {})).toEqual([{ accountLabel: "team", reading: null }]);
  const row = await t.run(({ db }) => db.query("sandboxProviderVars")
    .withIndex("by_owner", q => q.eq("ownerId", repoId)).unique());
  expect(row?.entries).toEqual([]);
  expect((await discovery("POSTGRES_READ_REPLICA_URL")).map(repo => repo.id)).toEqual([repoId]);
  await owner.mutation(api.repoEnvVars.removeVar, { repoId, key: "POSTGRES_READ_REPLICA_URL" });
  expect(await discovery("POSTGRES_READ_REPLICA_URL")).toEqual([]);
  await t.mutation(internal.teamEnvVars.upsertVarInternal, { teamId, key: "SUPABASE_ACCESS_TOKEN", value: "team" });
  expect(await discovery("SUPABASE_ACCESS_TOKEN")).toHaveLength(2);
  await owner.mutation(api.teamEnvVars.removeVar, { teamId, key: "SUPABASE_ACCESS_TOKEN" });
  expect(await discovery("SUPABASE_ACCESS_TOKEN")).toEqual([]);
  await t.mutation(internal.teamEnvVars.upsertVarInternal, { teamId, key, value: "team-token" });
  expect(await targets()).toEqual([{ teamId, accountLabel: "team" }]);
  await owner.mutation(api.teamEnvVars.removeVar, { teamId, key });
  expect((await targets())[0]?.tokenRepoId).toBe(repoId);
  await owner.mutation(api.repoEnvVars.removeVar, { repoId, key });
  expect(await targets()).toEqual([]);
});

test("backfilled settings track provider rotations and removals while preserving repo precedence", async () => {
  const t = convexTest(schema, modules);
  const { repoId, teamId } = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: "owner" });
    const teamId = await db.insert("teams", { name: "team", createdBy: userId, createdAt: 0 });
    await db.insert("teamMembers", { teamId, userId, role: "owner", joinedAt: 0 });
    const repoId = await db.insert("githubRepos", {
      teamId, owner: "example", name: "app", installationId: 1, connectedBy: userId,
    });
    const vars = [{ key: "UNRELATED", value: "excluded" }];
    await db.insert("teamEnvVars", { teamId, updatedAt: 0, vars: [...vars, { key: "VERCEL_TOKEN", value: "team" }] });
    await db.insert("repoEnvVars", { repoId, updatedAt: 0, vars: [...vars, { key: "VERCEL_TOKEN", value: "old" }] });
    return { repoId, teamId };
  });
  for (const table of ["repoEnvVars", "teamEnvVars"] as const) {
    await t.mutation(internal.migrations.backfillSandboxProviderVars, { table });
    await t.mutation(internal.migrations.backfillSandboxProviderVars, { table });
  }
  const entries = async () => {
    const { apps } = await t.query(internal.githubRepos.visibleSandboxApps, { cursor: null });
    const settings = await t.query(internal.githubRepos.getSandboxSettings, { repoId });
    expect(apps).toEqual([{ repoId, settings }]);
    return settings.entries.map(entry => entry.value);
  };
  expect(await entries()).toEqual(["team", "old"]);
  const key = "VERCEL_TOKEN";
  await t.mutation(internal.repoEnvVars.upsertVarInternal, { repoId, key, value: "new" });
  await t.mutation(internal.teamEnvVars.upsertVarInternal, { teamId, key, value: "rotated" });
  expect(await entries()).toEqual(["rotated", "new"]);
  const owner = t.withIdentity({ subject: "owner" });
  await owner.mutation(api.repoEnvVars.removeVar, { repoId, key });
  expect(await entries()).toEqual(["rotated"]);
  await owner.mutation(api.teamEnvVars.removeVar, { teamId, key });
  expect(await entries()).toEqual([]);
});

test("sweep pages include every visible app once and skip computers and hidden apps", async () => {
  const t = convexTest(schema, modules);
  const visible = await t.run(async ({ db }) => {
    const userId = await db.insert("users", {});
    const computerId = await db.insert("computers", {
      userId, name: "computer", tokenHash: "hash", sealedToken: "sealed", createdAt: 0,
    });
    const app = { owner: "example", installationId: 1 };
    await db.insert("githubRepos", { ...app, name: "computer", computerId });
    await db.insert("githubRepos", { ...app, name: "hidden", hidden: true });
    const ids = [];
    for (let i = 0; i < 7; i++) {
      ids.push(await db.insert("githubRepos", { ...app, name: String(i), hidden: i === 0 ? false : undefined }));
    }
    return ids;
  });
  const first = await t.query(internal.githubRepos.visibleSandboxApps, { cursor: null });
  expect(first.next).not.toBeNull();
  const last = await t.query(internal.githubRepos.visibleSandboxApps, { cursor: first.next });
  expect(last.next).toBeNull();
  expect([...first.apps, ...last.apps].map(app => app.repoId).sort()).toEqual(visible.sort());
});

describe("selectVercelCredentials", () => {
  test("uses the target app's VERCEL_PROJECT_ID and sibling token/team", () => {
    const selected = selectVercelCredentials(eprocVars, [webVars]);
    expect(selected).toEqual({
      ok: true,
      token: "tok_web",
      teamId: "team_web",
      projectId: "prj_eproc",
    });
  });

  test("does not borrow a sibling app's VERCEL_PROJECT_ID", () => {
    const selected = selectVercelCredentials(
      { VERCEL_TOKEN: "tok", VERCEL_TEAM_ID: "team" },
      [webVars],
    );
    expect(selected.ok).toBe(false);
    if (selected.ok) return;
    expect(selected.missing).toEqual(["VERCEL_PROJECT_ID"]);
    expect(selected.message).toContain("not borrowed from a sibling");
    expect(selected.message).not.toContain("prj_web");
  });

  test("returns a handled missing-env result instead of throwing", () => {
    expect(() => selectVercelCredentials({}, [])).not.toThrow();
    const selected = selectVercelCredentials({}, [teamTokenVars]);
    expect(selected.ok).toBe(false);
    if (selected.ok) return;
    expect(selected.missing).toEqual(["VERCEL_PROJECT_ID"]);
  });

  test("treats whitespace-only VERCEL_PROJECT_ID as missing", () => {
    const selected = selectVercelCredentials(
      {
        VERCEL_TOKEN: "tok",
        VERCEL_TEAM_ID: "team",
        VERCEL_PROJECT_ID: "   ",
      },
      [webVars],
    );
    expect(selected.ok).toBe(false);
    if (selected.ok) return;
    expect(selected.missing).toEqual(["VERCEL_PROJECT_ID"]);
  });
});

test("presentEnv treats empty and whitespace as unset", () => {
  expect(presentEnv(undefined)).toBeUndefined();
  expect(presentEnv("")).toBeUndefined();
  expect(presentEnv("  ")).toBeUndefined();
  expect(presentEnv("prj_x")).toBe("prj_x");
});
