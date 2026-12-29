import { describe, expect, test } from "bun:test";
import { convexTest } from "convex-test";
import { internal } from "../convex/_generated/api";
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
