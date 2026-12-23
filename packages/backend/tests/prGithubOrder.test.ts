import { createHmac } from "node:crypto";
import { makeFunctionReference } from "convex/server";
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
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import * as GithubAuth from "../convex/githubAuth";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";
import { insertStandaloneSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|ada";
const PR_URL = "https://github.com/vvedantb/eva/pull/1";
const SECRET = "webhook-secret";

const github = { state: "open", draft: false, body: "" };
type Moment = "readPr" | "readFiles";
const meanwhile = new Map<Moment, () => Promise<void>>();
async function runPlannedChange(moment: Moment): Promise<void> {
  const change = meanwhile.get(moment);
  meanwhile.delete(moment);
  await change?.();
}

const octokit = {
  paginate: async () => {
    await runPlannedChange("readFiles");
    return [
      { filename: "a.ts", status: "added", additions: 1, deletions: 0, patch: "+a" },
    ];
  },
  graphql: async (mutation: string) => {
    github.draft = mutation.includes("convertPullRequestToDraft");
  },
  rest: {
    pulls: {
      listFiles: {},
      get: async () => {
        const data = {
          ...github,
          title: "Title",
          merged: false,
          node_id: "pr",
          labels: [],
        };
        await runPlannedChange("readPr");
        return { data };
      },
      update: async (patch: { state?: string; body?: string }) => {
        github.state = patch.state ?? github.state;
        github.body = patch.body ?? github.body;
        return { data: { ...github, node_id: "pr", labels: [] } };
      },
    },
  },
};
const realGithubAuth = { ...GithubAuth };
mock.module("../convex/githubAuth", () => ({
  ...realGithubAuth,
  getInstallationOctokit: async () => octokit,
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  stubEnv("GITHUB_WEBHOOK_SECRET", SECRET);
  meanwhile.clear();
  Object.assign(github, { state: "open", draft: false, body: "" });
});
afterEach(() => {
  vi.useRealTimers();
  unstubAllEnvs();
});

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Fix it",
      status: "active",
      branchName: "eva/session",
    });
    await ctx.db.insert("pullRequests", {
      repoId,
      prUrl: PR_URL,
      prNumber: 1,
      state: "open",
      primary: true,
      origin: "eva",
      owner: { kind: "session", sessionId },
      createdAt: 0,
      updatedAt: 0,
    });
    return { userId, repoId, sessionId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;

function jobRunner(f: Fixture, kind: "action" | "mutation", name: RegExp) {
  const started = new Set<Id<"_scheduled_functions">>();
  const waiting = async () =>
    (
      await f.t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())
    ).filter((job) => name.test(job.name) && !started.has(job._id));
  return {
    waiting,
    run: async () => {
      for (const job of await waiting()) {
        started.add(job._id);
        if (kind === "action") {
          await f.t.action(makeFunctionReference<"action">(job.name), job.args[0]);
        } else {
          await f.t.mutation(
            makeFunctionReference<"mutation">(job.name),
            job.args[0],
          );
        }
      }
    },
  };
}

describe("a status changed back while the PR change runs", () => {
  const cases = [
    { from: "in_progress", to: "cancelled", back: "in_progress", ends: { state: "open", draft: true } },
    { from: "in_progress", to: "code_review", back: "in_progress", ends: { state: "open", draft: true } },
    { from: "cancelled", to: "in_progress", back: "code_review", ends: { state: "open", draft: false } },
  ] as const;
  for (const { from, to, back, ends } of cases) {
    test(
      `leaves the PR as asked: ${from}, ${to}, ${back}`,
      async () => {
        const f = await fixture();
        const setStatus = (status: typeof to | typeof back) =>
          f.asUser.mutation(api.sessions.updateStatus, { id: f.sessionId, status });
        const jobs = jobRunner(f, "action", /taskWorkflowActions|prLifecycle/);
        if (from === "cancelled") {
          await setStatus("cancelled");
          await jobs.run();
        } else {
          github.draft = true;
        }
        await setStatus(to);
        meanwhile.set("readPr", async () => {
          await setStatus(back);
          await jobs.run();
        });
        await jobs.run();
        await jobs.run();
        expect(github).toMatchObject(ends);
      },
      TIMEOUT_MS,
    );
  }
});

describe("PR webhooks that arrive out of order", () => {
  async function deliver(
    f: Fixture,
    action: string,
    at: string,
    pr: { draft?: boolean; merged?: boolean; title?: string } = {},
  ) {
    const body = JSON.stringify({
      action,
      pull_request: { html_url: PR_URL, updated_at: at, title: "Title", ...pr },
      repository: { name: "eva", owner: { login: "vvedantb" } },
    });
    const response = await f.t.fetch("/api/github/webhook", {
      method: "POST",
      headers: {
        "X-GitHub-Event": "pull_request",
        "X-GitHub-Delivery": `${action}-${at}`,
        "X-Hub-Signature-256": `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`,
      },
      body,
    });
    expect(response.status).toBe(200);
  }
  const FIRST = "2026-12-23T01:00:00Z";
  const SECOND = "2026-12-23T01:00:05Z";
  const events = {
    "closed then reopened": {
      late: ["closed", FIRST, { merged: false }],
      early: ["reopened", SECOND, {}],
      ends: { state: "open" },
    },
    "ready then back to draft": {
      late: ["ready_for_review", FIRST, { draft: false }],
      early: ["converted_to_draft", SECOND, { draft: true }],
      ends: { state: "draft" },
    },
    "two renames": {
      late: ["edited", FIRST, { title: "Old name" }],
      early: ["edited", SECOND, { title: "New name" }],
      ends: { title: "New name" },
    },
    "merged then renamed": {
      late: ["closed", FIRST, { merged: true, title: "Old name" }],
      early: ["edited", SECOND, { title: "New name" }],
      ends: { state: "merged", title: "New name" },
    },
  } as const;
  for (const [name, { late, early, ends }] of Object.entries(events)) {
    test(
      `keep what happened last: ${name}`,
      async () => {
        const f = await fixture();
        const jobs = jobRunner(f, "mutation", /handlePullRequestEvent/);
        await deliver(f, ...early);
        await jobs.run();
        await deliver(f, ...late);
        await jobs.run();
        const row = await f.t.run((ctx) => ctx.db.query("pullRequests").unique());
        expect(row).toMatchObject(ends);
      },
      TIMEOUT_MS,
    );
  }
});

test(
  "a PR body edited while Eva reads the files keeps the edit",
  async () => {
    const f = await fixture();
    github.body = "First text";
    meanwhile.set("readFiles", async () => {
      github.body = "Text a person wrote";
    });
    await f.t.action(internal.github.generatePrDescription, {
      installationId: 1,
      repoOwner: "vvedantb",
      repoName: "eva",
      prUrl: PR_URL,
      sandboxId: "sbx_1",
      repoId: f.repoId,
      owner: { kind: "session", sessionId: f.sessionId },
    });
    expect(github.body).toContain("Text a person wrote");
    expect(github.body).toContain("eva-merge-risk");
  },
  TIMEOUT_MS,
);

test(
  "a queue order that names a message that just started still applies",
  async () => {
    const f = await fixture();
    const [first, second, third] = await f.t.run(async (ctx) => {
      const chatId = await ctx.db.insert("sessionChats", {
        sessionId: f.sessionId,
        repoId: f.repoId,
        userId: f.userId,
      });
      const add = (order: number) =>
        ctx.db.insert("queuedMessages", {
          parentId: chatId,
          userId: f.userId,
          content: `message ${order}`,
          order,
          createdAt: order,
        });
      return [await add(0), await add(1), await add(2)];
    });
    await f.t.run((ctx) => ctx.db.delete(first));
    await f.asUser.mutation(api.queuedMessages.reorder, {
      parentId: f.sessionId,
      orderedIds: [first, third, second],
    });
    const rows = await f.t.run((ctx) => ctx.db.query("queuedMessages").collect());
    const order = rows.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    expect(order.map((row) => row._id)).toEqual([third, second]);
  },
  TIMEOUT_MS,
);
