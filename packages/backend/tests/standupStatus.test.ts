import { convexTest } from "convex-test";
import { expect, test } from "bun:test";
import { api } from "../convex/_generated/api";
import type { Doc } from "../convex/_generated/dataModel";
import { DAILY_STANDUP_KEY } from "../convex/_automations/systemAutomations";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

type Run = Pick<Doc<"automationRuns">, "status" | "resultSummary" | "finishedAt">;

const published = (finishedAt: number): Run => ({ status: "success", resultSummary: "Done", finishedAt });
const noSummary: Run = { status: "success", finishedAt: 900 };
const emptySummary: Run = { status: "success", resultSummary: "", finishedAt: 900 };
const unfinished: Run = { status: "success", resultSummary: "Done" };
const running: Run = { status: "running" };
const failed: Run = { status: "error", resultSummary: "Partial", finishedAt: 900 };

const cases: { name: string; oldestFirst: Run[]; unreadAt: number | null }[] = [
  { name: "no runs", oldestFirst: [], unreadAt: null },
  { name: "the newest of two published runs", oldestFirst: [published(100), published(200)], unreadAt: 200 },
  { name: "the newest run, not the latest finish time", oldestFirst: [published(300), published(200)], unreadAt: 200 },
  { name: "newer runs with nothing to show", oldestFirst: [published(100), noSummary, emptySummary, unfinished], unreadAt: 100 },
  { name: "newer running and failed runs", oldestFirst: [published(100), running, failed], unreadAt: 100 },
  { name: "no published run at all", oldestFirst: [noSummary, running, failed], unreadAt: null },
  { name: "a published run at the scan limit", oldestFirst: [published(100), ...Array<Run>(30).fill(noSummary)], unreadAt: 100 },
  { name: "a published run past the scan limit", oldestFirst: [published(100), ...Array<Run>(31).fill(noSummary)], unreadAt: null },
];

test.each(cases)("standup badge agrees with the Today list: $name", async ({ oldestFirst, unreadAt }) => {
  const t = convexTest(schema, modules);
  const user = t.withIdentity({ subject: "standup-reader" });
  const repoId = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: "standup-reader" });
    const repoId = await db.insert("githubRepos", { owner: "test", name: "repo", installationId: 1, connectedBy: userId });
    const automationId = await db.insert("automations", {
      repoId, title: "Daily standup", description: "", cronSchedule: "0 9 * * *", enabled: true,
      systemKey: DAILY_STANDUP_KEY, createdBy: userId, createdAt: 1, updatedAt: 1,
    });
    for (const run of oldestFirst) {
      await db.insert("automationRuns", { ...run, automationId, repoId, startedAt: 1, acknowledged: false });
    }
    return repoId;
  });
  expect(await user.query(api.today.standupStatus, { repoId })).toEqual({ enabled: true, unreadAt });
  const [newest] = await user.query(api.today.listStandups, { repoId });
  expect(newest?.publishedAt ?? null).toBe(unreadAt);
  await user.mutation(api.today.markStandupsRead, { repoId });
  expect(await user.query(api.today.standupStatus, { repoId })).toEqual({ enabled: true, unreadAt: null });
});
