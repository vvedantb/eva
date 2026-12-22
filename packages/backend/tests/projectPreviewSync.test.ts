import { createHmac, randomUUID } from "node:crypto";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import schema from "../convex/schema";
import { buildProjectBranchName } from "../convex/_git/branchNames";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";

const TIMEOUT_MS = 30_000;
const SECRET = "webhook-secret";
const NEW_COMMIT = "4f1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c";

describe("project preview sync", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stubEnv("GITHUB_WEBHOOK_SECRET", SECRET);
  });
  afterEach(() => {
    vi.useRealTimers();
    unstubAllEnvs();
  });

  test(
    "a GitHub push to the project branch makes the running preview pull that commit",
    async () => {
      const t = convexTest(schema, modules);
      const projectId = await t.run(async (ctx) => {
        const userId = await ctx.db.insert("users", { clerkId: "clerk|ada" });
        const repoId = await ctx.db.insert("githubRepos", {
          owner: "vvedantb",
          name: "eva",
          installationId: 1,
          connectedBy: userId,
        });
        const project = await ctx.db.insert("projects", {
          repoId,
          userId,
          title: "Billing rewrite",
          rawInput: "rewrite billing",
          numId: 1,
        });
        await ctx.db.insert("sessions", {
          repoId,
          userId,
          title: "Billing rewrite (preview)",
          previewOf: project,
          status: "active",
          sandboxId: "sbx-preview",
          branchName: buildProjectBranchName(project),
          baseBranch: "main",
        });
        return project;
      });

      const push = async (ref: string, deliveryId: string = randomUUID()) => {
        const body = JSON.stringify({
          ref,
          after: NEW_COMMIT,
          repository: { name: "eva", owner: { login: "vvedantb" } },
          commits: [],
        });
        const signature = `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`;
        const response = await t.fetch("/api/github/webhook", {
          method: "POST",
          headers: {
            "X-GitHub-Event": "push",
            "X-GitHub-Delivery": deliveryId,
            "X-Hub-Signature-256": signature,
            "content-type": "application/json",
          },
          body,
        });
        expect(response.status).toBe(200);
        vi.advanceTimersByTime(1);
        await t.finishInProgressScheduledFunctions();
      };
      const state = () =>
        t.run(async (ctx) => ({
          preview: (await ctx.db.get(projectId))?.preview,
          syncs: (await ctx.db.system.query("_scheduled_functions").collect())
            .filter((job) => job.name.includes("syncProjectPreview"))
            .map((job) => job.args[0]),
        }));

      await push("refs/heads/feature/other");
      expect(await state()).toEqual({ preview: undefined, syncs: [] });

      await push(`refs/heads/${buildProjectBranchName(projectId)}`);
      const after = await state();
      expect(after.preview).toMatchObject({
        kind: "syncing",
        attempt: 1,
        commit: NEW_COMMIT,
      });
      expect(after.syncs).toEqual([
        {
          projectId,
          attempt: 1,
          mode: "pull",
          sessionId: expect.any(String),
          sandboxId: "sbx-preview",
          repoId: expect.any(String),
          branch: buildProjectBranchName(projectId),
        },
      ]);

      const handled = () =>
        t.run(async (ctx) =>
          (await ctx.db.system.query("_scheduled_functions").collect()).filter(
            (job) => job.name.includes("handlePushToBaseBranch"),
          ).length,
        );
      const before = await handled();
      await push("refs/heads/feature/other", "delivery-1");
      await push("refs/heads/feature/other", "delivery-1");
      expect(await handled()).toBe(before + 1);
    },
    TIMEOUT_MS,
  );
});
