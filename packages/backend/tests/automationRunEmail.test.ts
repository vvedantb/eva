import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { CHANGELOG_AUTOMATION_TITLE } from "../convex/_changelog/entry";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";

const TIMEOUT_MS = 30_000;
const OWNER = "clerk|automation-owner";
const DELIVERY = "automationEmail:sendAutomationEmail";
const PREV_WEB_APP_URL = process.env.WEB_APP_URL;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  process.env.WEB_APP_URL = "https://eva.example.com";
});
afterEach(() => {
  unstubAllEnvs();
  vi.useRealTimers();
  if (PREV_WEB_APP_URL === undefined) delete process.env.WEB_APP_URL;
  else process.env.WEB_APP_URL = PREV_WEB_APP_URL;
});

async function succeededRun(
  opts: { emailAutoSend?: boolean; title?: string } = {},
) {
  const t = convexTest(schema, modules);
  const runId = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      clerkId: OWNER,
      email: "owner@example.com",
      firstName: "Owner",
      notificationPrefs: { productUpdates: true },
    });
    const teammateId = await ctx.db.insert("users", {
      clerkId: "clerk|teammate",
      email: "teammate@example.com",
    });
    const optedOutId = await ctx.db.insert("users", {
      clerkId: "clerk|opted-out",
      email: "opted-out@example.com",
      notificationPrefs: { email: false },
    });
    await ctx.db.insert("users", {
      clerkId: "clerk|outsider",
      email: "outsider@example.com",
      notificationPrefs: { productUpdates: true },
    });
    const teamId = await ctx.db.insert("teams", {
      name: "Eva",
      createdBy: userId,
      createdAt: 0,
    });
    for (const memberId of [userId, teammateId, optedOutId]) {
      await ctx.db.insert("teamMembers", {
        teamId,
        userId: memberId,
        role: memberId === userId ? "owner" : "member",
        joinedAt: 0,
      });
    }
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
      teamId,
    });
    const automationId = await ctx.db.insert("automations", {
      repoId,
      title: opts.title ?? "Nightly audit",
      description: "Audit the repo",
      cronSchedule: "",
      enabled: true,
      sendEmail: true,
      emailAutoSend: opts.emailAutoSend,
      createdBy: userId,
      createdAt: 0,
      updatedAt: 0,
    });
    return ctx.db.insert("automationRuns", {
      automationId,
      repoId,
      status: "running",
      startedAt: 0,
      acknowledged: false,
    });
  });
  await t.mutation(internal.automations.updateRunStatus, {
    runId,
    status: "success",
    resultSummary: "All **green**",
  });
  const deliveries = async () =>
    (
      await t.run(async (ctx) =>
        ctx.db.system.query("_scheduled_functions").collect(),
      )
    ).filter((job) => job.name === DELIVERY).length;
  return {
    t,
    runId,
    owner: t.withIdentity({ subject: OWNER }),
    email: async () => (await t.run(async (ctx) => ctx.db.get(runId)))?.email,
    deliveries,
    forDelivery: () =>
      t.query(internal.automations.getRunForEmail, { runId }),
  };
}

describe("automation run email", () => {
  test(
    "a success drafts the email for review and delivers nothing",
    async () => {
      const f = await succeededRun();
      expect(await f.email()).toEqual({
        status: "draft",
        subject: "eva: Nightly audit #1",
        body: "All **green**",
      });
      expect(await f.deliveries()).toBe(0);
      expect(await f.forDelivery()).toBeNull();
    },
    TIMEOUT_MS,
  );

  test(
    "the newest email waits in its owner's Inbox until it is sent or discarded",
    async () => {
      const f = await succeededRun();
      const waiting = async (person = f.owner) =>
        (await person.query(api.needsYou.list, {})).map((row) => [row.title, row.detail]);
      const draft = [["Nightly audit", "Email draft ready to send"]];
      expect(await waiting()).toEqual(draft);
      await f.t.run(async ctx => {
        const run = await ctx.db.get(f.runId);
        if (!run) throw new Error("Missing run");
        await ctx.db.patch(run.automationId, { inboxEmail: undefined });
      });
      expect(await waiting()).toEqual(draft);
      expect(await f.t.mutation(internal.migrations.backfillInboxEmails, {})).toBe(true);
      expect(await waiting()).toEqual(draft);
      expect(await waiting(f.t.withIdentity({ subject: "clerk|teammate" }))).toEqual([]);
      const userId = await f.owner.query(api.auth.me, {});
      await f.t.mutation(internal.migrations.refreshInboxScope, { userId });
      expect(await waiting()).toEqual(draft);

      const newerRunId = await f.t.run(async (ctx) => {
        const run = await ctx.db.get(f.runId);
        if (!run) throw new Error("The run is missing");
        const { _id, _creationTime, ...fields } = run;
        return ctx.db.insert("automationRuns", fields);
      });
      expect(await waiting()).toEqual(draft);
      await f.owner.mutation(api.automations.discardRunEmail, { runId: newerRunId });
      expect(await waiting()).toEqual([]);

      await f.t.run((ctx) =>
        ctx.db.patch(newerRunId, { email: { status: "sending", attempt: 1, subject: "Nightly audit", body: "All green" } }),
      );
      await f.t.mutation(internal.automations.finishRunEmail, {
        runId: newerRunId, attempt: 1, outcome: { status: "failed" },
      });
      expect(await waiting()).toEqual([["Nightly audit", "Email failed to send"]]);
    },
    TIMEOUT_MS,
  );

  test(
    "a custom automation emails the opted-in members of its repo's team only",
    async () => {
      const f = await succeededRun({ emailAutoSend: true });
      const preview = await f.owner.query(api.automations.previewRunEmail, {
        runId: f.runId,
      });
      expect(preview?.recipientCount).toBe(2);
      const delivery = await f.forDelivery();
      expect(delivery?.recipients.map((r) => r.email).sort()).toEqual([
        "owner@example.com",
        "teammate@example.com",
      ]);
    },
    TIMEOUT_MS,
  );

  test(
    "the email links to the run's video, but not to one that failed",
    async () => {
      const f = await succeededRun();
      const html = async () =>
        (await f.owner.query(api.automations.previewRunEmail, { runId: f.runId }))?.html;
      expect(await html()).not.toContain("Watch the video");

      await f.t.run(async (ctx) => {
        const run = await ctx.db.get(f.runId);
        if (!run) throw new Error("The run is missing");
        await ctx.db.patch(run.automationId, { numId: 7, makeVideo: true });
      });
      expect(await html()).toContain("/automations/7/latest");

      await f.t.run((ctx) =>
        ctx.db.patch(f.runId, { video: { status: "failed", error: "No app" } }),
      );
      expect(await html()).not.toContain("Watch the video");
    },
    TIMEOUT_MS,
  );

  test(
    "the changelog email shows the thumbnail only once its video is published",
    async () => {
      const f = await succeededRun({ emailAutoSend: true, title: CHANGELOG_AUTOMATION_TITLE });
      const storageId = await f.t.run((ctx) => ctx.storage.store(new Blob(["mp4"])));
      const posterId = await f.t.run((ctx) => ctx.storage.store(new Blob(["jpeg"])));
      const posterUrl = await f.t.run((ctx) => ctx.storage.getUrl(posterId));
      const videoWhen = async (status: "ready" | "published") => {
        await f.t.run((ctx) => ctx.db.patch(f.runId, { video: { status, storageId, posterId } }));
        return (await f.forDelivery())?.video;
      };
      expect(await videoWhen("ready")).toBeUndefined();
      expect(await videoWhen("published")).toEqual({ path: "/whats-new", posterUrl: posterUrl ?? "" });
    },
    TIMEOUT_MS,
  );

  test(
    "the weekly changelog goes to every user with Product updates on, only",
    async () => {
      const f = await succeededRun({
        emailAutoSend: true,
        title: CHANGELOG_AUTOMATION_TITLE,
      });
      const delivery = await f.forDelivery();
      expect(delivery?.recipients.map((r) => r.email).sort()).toEqual([
        "outsider@example.com",
        "owner@example.com",
      ]);
    },
    TIMEOUT_MS,
  );

  test(
    "the weekly changelog title is reserved for new and renamed automations",
    async () => {
      const f = await succeededRun();
      const repoId = await f.t.run(
        async (ctx) => (await ctx.db.get(f.runId))?.repoId,
      );
      if (!repoId) throw new Error("fixture repo missing");
      await expect(
        f.owner.mutation(api.automations.create, {
          repoId,
          title: ` ${CHANGELOG_AUTOMATION_TITLE} `,
        }),
      ).rejects.toThrow("reserved");
      const id = await f.owner.mutation(api.automations.create, {
        repoId,
        title: "Weekly notes",
      });
      await expect(
        f.owner.mutation(api.automations.update, {
          id,
          title: CHANGELOG_AUTOMATION_TITLE,
        }),
      ).rejects.toThrow("reserved");

      const changelog = await succeededRun({ title: CHANGELOG_AUTOMATION_TITLE });
      const automationId = await changelog.t.run(
        async (ctx) => (await ctx.db.get(changelog.runId))?.automationId,
      );
      if (!automationId) throw new Error("fixture automation missing");
      await expect(
        changelog.owner.mutation(api.automations.update, {
          id: automationId,
          title: "Renamed",
        }),
      ).rejects.toThrow("can't change");
    },
    TIMEOUT_MS,
  );

  test(
    "sending a draft delivers once; a second send and later edits are refused",
    async () => {
      const f = await succeededRun();
      await f.owner.mutation(api.automations.updateRunEmail, {
        runId: f.runId,
        subject: "  Edited subject  ",
        body: "Edited body",
      });
      await f.owner.mutation(api.automations.sendRunEmail, { runId: f.runId });
      await expect(
        f.owner.mutation(api.automations.sendRunEmail, { runId: f.runId }),
      ).rejects.toThrow("no longer a draft");
      await expect(
        f.owner.mutation(api.automations.updateRunEmail, {
          runId: f.runId,
          subject: "Too late",
          body: "Too late",
        }),
      ).rejects.toThrow("no longer a draft");

      expect(await f.deliveries()).toBe(1);
      expect(await f.forDelivery()).toMatchObject({
        subject: "Edited subject",
        body: "Edited body",
      });
    },
    TIMEOUT_MS,
  );

  test(
    "a discarded draft can never be sent or delivered",
    async () => {
      const f = await succeededRun();
      await f.owner.mutation(api.automations.discardRunEmail, {
        runId: f.runId,
      });
      await expect(
        f.owner.mutation(api.automations.sendRunEmail, { runId: f.runId }),
      ).rejects.toThrow("no longer a draft");
      expect((await f.email())?.status).toBe("discarded");
      expect(await f.deliveries()).toBe(0);
      expect(await f.forDelivery()).toBeNull();
    },
    TIMEOUT_MS,
  );

  test(
    "auto-send skips review and delivers exactly once",
    async () => {
      const f = await succeededRun({ emailAutoSend: true });
      expect((await f.email())?.status).toBe("sending");
      expect(await f.deliveries()).toBe(1);
      expect(await f.forDelivery()).toMatchObject({
        subject: "eva: Nightly audit #1",
      });
    },
    TIMEOUT_MS,
  );

  test(
    "an email counts as sent only once its delivery reports success",
    async () => {
      const f = await succeededRun({ emailAutoSend: true });
      const finish = (outcome: { status: "sent" | "failed" }) =>
        f.t.mutation(internal.automations.finishRunEmail, { runId: f.runId, attempt: 1, outcome });
      await finish({ status: "failed" });
      await finish({ status: "sent" });
      expect((await f.email())?.status).toBe("failed");
      expect(await f.forDelivery()).toBeNull();
    },
    TIMEOUT_MS,
  );

  test(
    "a delivery where every send throws marks the email failed",
    async () => {
      stubEnv("SENDGRID_API_KEY", undefined);
      stubEnv("ENCRYPTION_KEY", "test-key");
      stubEnv("CONVEX_SITE_URL", "https://convex.example.com");
      const f = await succeededRun({ emailAutoSend: true });
      await f.t.action(internal.automationEmail.sendAutomationEmail, {
        runId: f.runId,
        attempt: 1,
        reachedSomeone: false,
      });
      const email = await f.email();
      expect(email?.status).toBe("failed");
      expect(email?.undeliveredUserIds).toHaveLength(2);
    },
    TIMEOUT_MS,
  );

  test(
    "sending again reaches only the missed people, and an old timeout cannot end it",
    async () => {
      const f = await succeededRun({ emailAutoSend: true });
      const missed = (await f.forDelivery())?.recipients.find(
        (person) => person.email === "teammate@example.com",
      );
      if (!missed) throw new Error("teammate missing");
      const finish = (attempt: number, outcome: { status: "sent" | "failed"; undeliveredUserIds?: Id<"users">[] }) =>
        f.t.mutation(internal.automations.finishRunEmail, { runId: f.runId, attempt, outcome });
      const resend = () => f.owner.mutation(api.automations.resendRunEmail, { runId: f.runId });

      await finish(1, { status: "sent", undeliveredUserIds: [missed.userId] });
      await resend();
      await expect(resend()).rejects.toThrow("nobody left");
      expect((await f.forDelivery())?.recipients).toEqual([missed]);
      expect(await f.deliveries()).toBe(2);

      await finish(1, { status: "failed" });
      expect((await f.email())?.status).toBe("sending");
      await finish(2, { status: "sent" });
      const email = await f.email();
      expect(email?.status).toBe("sent");
      expect(email?.undeliveredUserIds).toBeUndefined();
      await expect(resend()).rejects.toThrow("nobody left");
    },
    TIMEOUT_MS,
  );
});
