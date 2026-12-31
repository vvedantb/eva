import { convexTest } from "convex-test";
import { expect, test } from "bun:test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

const OWNER = "clerk|ada";

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: OWNER });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "acme",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
      rootDirectory: "apps/web",
      deploymentProjectName: "acme-web",
    });
    const tabId = await ctx.db.insert("appTabs", {
      repoId,
      name: "Database",
      icon: "IconDatabase",
      port: 5432,
      enabled: true,
      order: 0,
    });
    const automationId = await ctx.db.insert("automations", {
      repoId,
      title: "Nightly audit",
      description: "Audit the repo",
      cronSchedule: "",
      enabled: true,
      createdBy: userId,
      createdAt: 0,
      updatedAt: 0,
    });
    const runId = await ctx.db.insert("automationRuns", {
      automationId,
      repoId,
      status: "success",
      startedAt: 0,
      acknowledged: false,
      email: { status: "draft", subject: "Audit", body: "All green" },
    });
    return { repoId, tabId, runId };
  });
  return { t, owner: t.withIdentity({ subject: OWNER }), ...ids };
}

test("two edits of one tab, sent from the same screen, both stay", async () => {
  const f = await fixture();
  await f.owner.mutation(api.appTabs.update, { id: f.tabId, name: "Studio" });
  await f.owner.mutation(api.appTabs.update, { id: f.tabId, port: 6543 });
  const tab = await f.t.run(async (ctx) => ctx.db.get(f.tabId));
  expect(tab).toMatchObject({
    name: "Studio",
    icon: "IconDatabase",
    port: 6543,
  });
});

test("a run email's subject and body save on their own", async () => {
  const f = await fixture();
  await f.owner.mutation(api.automations.updateRunEmail, {
    runId: f.runId,
    subject: "Weekly audit",
  });
  await f.owner.mutation(api.automations.updateRunEmail, {
    runId: f.runId,
    body: "Two findings",
  });
  const run = await f.t.run(async (ctx) => ctx.db.get(f.runId));
  expect(run?.email).toMatchObject({
    subject: "Weekly audit",
    body: "Two findings",
  });
});

test("an empty deployment project clears the saved one", async () => {
  const f = await fixture();
  await f.owner.mutation(api.githubRepos.updateConfig, {
    repoId: f.repoId,
    deploymentProjectName: "",
  });
  const repo = await f.t.run(async (ctx) => ctx.db.get(f.repoId));
  expect(repo?.deploymentProjectName).toBeUndefined();
});
