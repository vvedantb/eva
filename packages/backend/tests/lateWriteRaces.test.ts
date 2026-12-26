import { convexTest } from "convex-test";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  test,
  vi,
} from "bun:test";
import { internal } from "../convex/_generated/api";
import type { Doc } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { encryptValue } from "../convex/encryption";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";
import { insertStandaloneSession } from "./_helpers/sessions";
import { spyGlobalFetch } from "./_helpers/spyGlobalFetch";

const TIMEOUT_MS = 30_000;
const PR_URL = "https://github.com/acme/eva/pull/7";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
  mock.restore();
  unstubAllEnvs();
});

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|ada" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "acme",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    return { userId, repoId };
  });
  return { t, ...ids };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;

describe("event automations", () => {
  const insertRun = (
    f: Fixture,
    automation: { enabled: boolean; systemKey?: string },
    run: Pick<Doc<"automationRuns">, "status"> & Partial<Doc<"automationRuns">>,
  ) =>
    f.t.run(async (ctx) => {
      const existing = await ctx.db.query("automations").first();
      const automationId =
        existing?._id ??
        (await ctx.db.insert("automations", {
          repoId: f.repoId,
          title: "Review responder",
          description: "",
          cronSchedule: "",
          trigger: { kind: "event", events: ["pr_feedback"] },
          createdBy: f.userId,
          createdAt: 0,
          updatedAt: 0,
          ...automation,
        }));
      return await ctx.db.insert("automationRuns", {
        automationId,
        repoId: f.repoId,
        startedAt: 0,
        acknowledged: false,
        targetUrl: PR_URL,
        eventKind: "pr_feedback",
        ...run,
      });
    });

  test(
    "an event that arrives as the automation is switched off does not block later events",
    async () => {
      const f = await fixture();
      const runId = await insertRun(f, { enabled: false }, { status: "queued" });
      await f.t.action(internal._automationEvents.flush.flush, {
        runId,
        event: {
          kind: "pr_feedback",
          owner: "acme",
          name: "eva",
          prUrl: PR_URL,
          prNumber: 7,
        },
      });
      const run = await f.t.run((ctx) => ctx.db.get(runId));
      expect(run?.status).toBe("cancelled");
      expect(run?.finishedAt).toBeDefined();
    },
    TIMEOUT_MS,
  );

  test(
    "feedback sent by a run someone cancelled is not sent again",
    async () => {
      const f = await fixture();
      const automation = { enabled: true, systemKey: "review-responder" };
      const cancelled = await insertRun(f, automation, {
        status: "cancelled",
        finishedAt: 5,
      });
      await f.t.mutation(internal._automationEvents.dispatch.settleEventRun, {
        runId: cancelled,
        status: "success",
        message: "Sent 2 comments",
        eventCursor: 42,
      });
      const next = await insertRun(f, automation, { status: "queued" });
      const context = await f.t.query(
        internal._automationEvents.dispatch.getFlushContext,
        { runId: next },
      );
      expect(context?.feedbackCursor).toBe(42);
    },
    TIMEOUT_MS,
  );
});

test(
  "a PR merged while it is sent for review stays merged",
  async () => {
    const f = await fixture();
    const sessionId = await f.t.run(async (ctx) => {
      const id = await insertStandaloneSession(ctx.db, {
        repoId: f.repoId,
        userId: f.userId,
        title: "Fix it",
        status: "active",
      });
      await ctx.db.insert("pullRequests", {
        repoId: f.repoId,
        prUrl: PR_URL,
        prNumber: 7,
        state: "merged",
        primary: true,
        origin: "eva",
        owner: { kind: "session", sessionId: id },
        createdAt: 0,
        updatedAt: 0,
      });
      return id;
    });
    await f.t.mutation(internal.sessions.setSessionPrState, {
      sessionId,
      prUrl: PR_URL,
      prState: "open",
    });
    const row = await f.t.run((ctx) => ctx.db.query("pullRequests").first());
    expect(row?.state).toBe("merged");
  },
  TIMEOUT_MS,
);

test(
  "a connector connected again during a disconnect stays connected",
  async () => {
    stubEnv("ENCRYPTION_KEY", "0".repeat(64));
    stubEnv("CONVEX_SITE_URL", "https://eva.convex.site");
    const f = await fixture();
    const teamId = await f.t.run((ctx) =>
      ctx.db.insert("teams", {
        name: "Acme",
        createdBy: f.userId,
        createdAt: 0,
      }),
    );
    const connect = async (accessToken: string) =>
      f.t.mutation(internal._connectors.tokens.putStoredToken, {
        teamId,
        connectedBy: f.userId,
        provider: "linear",
        actor: "user",
        accessToken: await encryptValue(accessToken),
        accessTokenExpiresAt: Date.now() + 1e6,
        refreshToken: null,
        refreshTokenExpiresAt: null,
        workspaceId: null,
        workspaceName: null,
        accountLabel: null,
        scopes: null,
      });
    await connect("old");
    let revoked = "";
    spyGlobalFetch().mockImplementation(async (_url, init) => {
      revoked = String(init?.body);
      await connect("new");
      return new Response("{}");
    });
    await f.t.action(internal._connectors.oauth.revokeAndDelete, {
      teamId,
      provider: "linear",
    });
    expect(revoked).toContain("old");
    const stored = await f.t.query(internal._connectors.tokens.getStoredToken, {
      teamId,
      provider: "linear",
    });
    expect(stored).not.toBeNull();
  },
  TIMEOUT_MS,
);

test(
  "a holder whose lease ran out does not release the next holder's lease",
  async () => {
    const f = await fixture();
    const claim = (ttlMs: number) =>
      f.t.mutation(internal.sandboxDaemon.claimDaemonLaunchLease, {
        entityId: "sandbox:1",
        ttlMs,
      });
    const release = async (leaseId: Awaited<ReturnType<typeof claim>>) => {
      if (leaseId) {
        await f.t.mutation(internal.sandboxDaemon.releaseDaemonLaunchLease, {
          leaseId,
        });
      }
    };
    const slow = await claim(-1);
    const next = await claim(60_000);
    expect(next).toBeTruthy();
    await release(slow);
    expect(await claim(60_000)).toBeFalsy();
    await release(next);
    expect(await claim(60_000)).toBeTruthy();
  },
  TIMEOUT_MS,
);
