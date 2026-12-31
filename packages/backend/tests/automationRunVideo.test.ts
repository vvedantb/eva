import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Doc } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

const OWNER = "clerk|video-owner";
const REPORT = "The report text";

async function runWithVideo(kind: "making" | "ready") {
  const t = convexTest(schema, modules);
  const { runId, storageId } = await t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob(["mp4"]));
    const userId = await ctx.db.insert("users", { clerkId: OWNER });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "acme",
      name: "web",
      installationId: 1,
      connectedBy: userId,
    });
    const automationId = await ctx.db.insert("automations", {
      repoId,
      title: "Weekly report",
      description: "Report on the week",
      cronSchedule: "",
      enabled: true,
      makeVideo: true,
      createdBy: userId,
      createdAt: 0,
      updatedAt: 0,
    });
    const video: Doc<"automationRuns">["video"] =
      kind === "making" ? { status: "making" } : { status: "ready", storageId };
    const runId = await ctx.db.insert("automationRuns", {
      automationId,
      repoId,
      status: "success",
      startedAt: 0,
      acknowledged: false,
      resultSummary: REPORT,
      video,
    });
    return { runId, storageId };
  });
  return {
    t,
    runId,
    storageId,
    owner: t.withIdentity({ subject: OWNER }),
    read: () => t.run(async (ctx) => ctx.db.get(runId)),
    fileExists: () =>
      t.run(async (ctx) => (await ctx.storage.getUrl(storageId)) !== null),
  };
}

describe("automation run video", () => {
  test("a failed video leaves the run successful with its text", async () => {
    const { t, runId, read } = await runWithVideo("making");
    await t.mutation(internal.automations.finishRunVideo, {
      runId,
      outcome: { error: "The app did not start" },
    });
    const run = await read();
    expect(run?.status).toBe("success");
    expect(run?.resultSummary).toBe(REPORT);
    expect(run?.video).toEqual({
      status: "failed",
      error: "The app did not start",
    });
  });

  test("a stopped video stays stopped, and its late upload is deleted", async () => {
    const { t, owner, runId, storageId, read, fileExists } =
      await runWithVideo("making");
    await owner.mutation(api.automations.stopRunVideo, { runId });
    await t.mutation(internal.automations.finishRunVideo, {
      runId,
      outcome: { storageId },
    });
    expect((await read())?.video?.status).toBe("failed");
    expect(await fileExists()).toBe(false);
  });

  test("only a finished video goes to What's New, and it can come down again", async () => {
    const making = await runWithVideo("making");
    await expect(
      making.owner.mutation(api.automations.setRunVideoPublished, {
        runId: making.runId,
        published: true,
      }),
    ).rejects.toThrow("no video");

    const ready = await runWithVideo("ready");
    const setPublished = (published: boolean) =>
      ready.owner.mutation(api.automations.setRunVideoPublished, {
        runId: ready.runId,
        published,
      });
    await setPublished(true);
    expect((await ready.read())?.video?.status).toBe("published");
    await setPublished(false);
    expect((await ready.read())?.video?.status).toBe("ready");
  });
});
