import { convexTest } from "convex-test";
import * as Sendgrid from "@sendgrid/mail";
import * as Ai from "ai";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  setSystemTime,
  test,
  vi,
} from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import * as Contents from "../convex/_github/contents";
import * as GithubAuth from "../convex/githubAuth";
import * as RuntimeGit from "../convex/_sandbox_runtime/git";
import * as RuntimeHelpers from "../convex/_sandbox_runtime/helpers";
import * as RuntimeServices from "../convex/_sandbox_runtime/services";
import { openSessionChatTurn } from "../convex/_chat/turnStore";
import { DEFAULT_AI_MODEL } from "../convex/validators";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";
import { insertStandaloneSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|ada";
const PR_URL = "https://github.com/vvedantb/eva/pull/1";

const nothing = async () => {};
type Moment = "check" | "comment" | "email" | "favicon" | "model" | "prCreate" | "prTitle" | "fetch" | "readTree";
const meanwhile = new Map<Moment, () => Promise<void>>();
async function runPlannedChange(moment: Moment): Promise<void> {
  const change = meanwhile.get(moment) ?? nothing;
  meanwhile.delete(moment);
  await change();
}

const github = {
  checks: new Array<string>(),
  comments: new Array<string>(),
  outdated: new Array<string>(),
  prTitle: "",
  favicon: "",
};
const commands = new Array<string>();
const mail = { send: mock(() => runPlannedChange("email")) };
const realSendgrid = { ...Sendgrid };
mock.module("@sendgrid/mail", () => ({
  ...realSendgrid,
  default: { setApiKey: () => {}, send: () => mail.send() },
}));

const octokit = {
  rest: {
    checks: {
      create: async ({ status }: { status: string }) => {
        github.checks.push(status);
        const id = github.checks.length;
        await runPlannedChange("check");
        return { data: { id } };
      },
      update: async (args: { check_run_id: number; status: string }) => {
        github.checks[args.check_run_id - 1] = args.status;
      },
    },
    repos: {
      compareCommitsWithBasehead: async () => ({ data: { ahead_by: 1 } }),
      getBranch: async () => ({
        data: { commit: { commit: { tree: { sha: "tree" } } } },
      }),
    },
    git: {
      getTree: async () => ({
        data: {
          truncated: false,
          tree: [{ path: "public/favicon.svg", type: "blob" }],
        },
      }),
    },
    issues: {
      addLabels: async () => {},
      createComment: async ({ body }: { body: string }) => {
        github.comments.push(body);
        const node_id = `comment-${github.comments.length}`;
        await runPlannedChange("comment");
        return { data: { node_id } };
      },
    },
    pulls: {
      list: async () => ({ data: [] }),
      create: async ({ title }: { title: string }) => {
        github.prTitle = title;
        await runPlannedChange("prCreate");
        return { data: { number: 1, html_url: PR_URL } };
      },
      get: async () => {
        await runPlannedChange("prTitle");
        return { data: { merged: false } };
      },
      update: async ({ title }: { title: string }) => {
        github.prTitle = title;
        return { data: {} };
      },
    },
  },
  graphql: async (_mutation: string, { id }: { id: string }) => {
    github.outdated.push(id);
  },
};

const realGithubAuth = { ...GithubAuth };
mock.module("../convex/githubAuth", () => ({
  ...realGithubAuth,
  getInstallationOctokit: async () => octokit,
}));
const realContents = { ...Contents };
mock.module("../convex/_github/contents", () => ({
  ...realContents,
  readFileAtRef: async () => ({ contents: null, skipped: null }),
  readFileBytesAtRef: async (_octokit: object, { path }: { path: string }) => {
    if (path !== "public/favicon.svg") return null;
    const bytes = new TextEncoder().encode(github.favicon);
    await runPlannedChange("favicon");
    return bytes;
  },
}));
const realAi = { ...Ai };
mock.module("ai", () => ({
  ...realAi,
  generateText: async () => {
    await runPlannedChange("model");
    return { text: "Title from the model" };
  },
}));
const realHelpers = { ...RuntimeHelpers };
mock.module("../convex/_sandbox_runtime/helpers", () => ({
  ...realHelpers,
  execHandle: async (_handle: object, command: string) => {
    commands.push(command);
    if (command.includes("cat-file")) {
      await runPlannedChange("fetch");
      return "found";
    }
    if (command.includes("read-tree")) {
      await runPlannedChange("readTree");
      return "c".repeat(40);
    }
    return "";
  },
}));
const realServices = { ...RuntimeServices };
mock.module("../convex/_sandbox_runtime/services", () => ({
  ...realServices,
  authorizedRunningHandle: async () => ({ id: "sbx_1" }),
}));
const realGit = { ...RuntimeGit };
mock.module("../convex/_sandbox_runtime/git", () => ({
  ...realGit,
  pushBranchToOrigin: async () => ({ pushed: true }),
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  meanwhile.clear();
  commands.length = 0;
  Object.assign(github, {
    checks: [],
    comments: [],
    outdated: [],
    prTitle: "",
    favicon: "",
  });
});
afterEach(() => {
  setSystemTime();
  vi.useRealTimers();
  mail.send.mockClear();
  unstubAllEnvs();
});

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      clerkId: CLERK_ID,
      email: "ada@example.com",
    });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "First title",
      status: "active",
      sandboxId: "sbx_1",
      branchName: "eva/session",
    });
    const chatId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId,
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
    return { userId, repoId, sessionId, chatId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

async function automationRun(
  f: Fixture,
  status: "running" | "success",
  automationId?: Id<"automations">,
) {
  return await f.t.run(async (ctx) => {
    const id =
      automationId ??
      (await ctx.db.insert("automations", {
        repoId: f.repoId,
        title: "Review",
        description: "Review it",
        cronSchedule: "",
        enabled: true,
        createdBy: f.userId,
        createdAt: 0,
        updatedAt: 0,
      }));
    const runId = await ctx.db.insert("automationRuns", {
      automationId: id,
      repoId: f.repoId,
      status,
      startedAt: 0,
      acknowledged: false,
      headSha: "sha1",
      targetUrl: PR_URL,
      resultSummary: "Looks fine",
    });
    return { automationId: id, runId };
  });
}

test(
  "an automation run cancelled while its GitHub check is created leaves no check running",
  async () => {
    const f = await fixture();
    const { runId } = await automationRun(f, "running");
    const sync = () =>
      f.t.action(internal._automations.checkRun.syncCheckRun, { runId });
    meanwhile.set("check", async () => {
      await f.asUser.mutation(api.automations.cancelRun, { runId });
      await sync();
    });
    await sync();
    await sync();
    expect(github.checks).toEqual(["completed"]);
  },
  TIMEOUT_MS,
);

describe("two automation runs that comment on one PR", () => {
  const post = (f: Fixture, runId: Id<"automationRuns">) =>
    f.t.action(internal._automations.prComment.postRunComment, { runId });

  test(
    "leave only the newer comment current when they finish together",
    async () => {
      const f = await fixture();
      const older = await automationRun(f, "success");
      const newer = await automationRun(f, "success", older.automationId);
      meanwhile.set("comment", () => post(f, newer.runId).then(() => undefined));
      await post(f, older.runId);
      expect(github.outdated).toEqual(["comment-1"]);
    },
    TIMEOUT_MS,
  );

  test(
    "leave the newer comment current when the older run finishes last",
    async () => {
      const f = await fixture();
      const older = await automationRun(f, "success");
      const newer = await automationRun(f, "success", older.automationId);
      await post(f, newer.runId);
      await post(f, older.runId);
      expect(github.outdated).toEqual(["comment-2"]);
    },
    TIMEOUT_MS,
  );
});

describe("a notification", () => {
  beforeEach(() => {
    stubEnv("SENDGRID_API_KEY", "test");
    stubEnv("SENDGRID_FROM_EMAIL", "eva@example.com");
    stubEnv("SENDGRID_DEV_TEST_EMAIL", "dev@example.com");
    stubEnv("WEB_APP_URL", "https://eva.test");
  });
  const notify = (f: Fixture) =>
    f.t.run((ctx) =>
      ctx.db.insert("notifications", {
        userId: f.userId,
        type: "task_assigned",
        title: 'Assigned: "Fix login"',
        read: false,
        createdAt: Date.now(),
      }),
    );
  const instant = (f: Fixture) =>
    f.t.action(internal.notificationEmail.sendUnreadForUser, { userId: f.userId });

  test(
    "is emailed once when two sends overlap",
    async () => {
      const f = await fixture();
      await notify(f);
      meanwhile.set("email", async () => {
        await instant(f);
        await f.t.action(internal.notificationDigest.sendDailyDigests, {});
      });
      await instant(f);
      expect(mail.send).toHaveBeenCalledTimes(1);
    },
    TIMEOUT_MS,
  );

  test(
    "whose email fails stays unsent, so the digest carries it",
    async () => {
      const f = await fixture();
      await notify(f);
      meanwhile.set("email", async () => {
        throw new Error("SendGrid is down");
      });
      await expect(instant(f)).rejects.toThrow("SendGrid is down");
      await f.t.action(internal.notificationDigest.sendDailyDigests, {});
      expect(mail.send).toHaveBeenCalledTimes(2);
    },
    TIMEOUT_MS,
  );
});

test(
  "an older logo sync never replaces a newer logo",
  async () => {
    const f = await fixture();
    const sync = () =>
      f.t.action(internal._githubRepos.logoSync.syncLogo, { repoId: f.repoId });
    github.favicon = "old";
    meanwhile.set("favicon", async () => {
      setSystemTime(Date.now() + 5);
      github.favicon = "new";
      await sync();
    });
    await sync();
    const logo = await f.t.run(async (ctx) => {
      const id = (await ctx.db.get(f.repoId))?.logoStorageId;
      return id === undefined ? null : await (await ctx.storage.get(id))?.text();
    });
    expect(logo).toBe("new");
  },
  TIMEOUT_MS,
);

describe("a title", () => {
  const rename = (f: Fixture, title: string) =>
    f.asUser.mutation(api.sessions.update, { id: f.sessionId, title });

  test(
    "a person types while a new one is generated is kept",
    async () => {
      const f = await fixture();
      await f.t.run((ctx) =>
        ctx.db.insert("messages", {
          parentId: f.chatId,
          role: "user",
          content: "Fix the login bug",
          timestamp: 1,
        }),
      );
      meanwhile.set("model", () => rename(f, "Typed").then(() => undefined));
      await f.asUser.action(api.textGen.regenerateSessionTitle, {
        sessionId: f.sessionId,
      });
      const session = await f.t.run((ctx) => ctx.db.get(f.sessionId));
      expect(session?.title).toBe("Typed");
      expect(session?.titleRegeneration).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "renamed twice reaches GitHub as the last one",
    async () => {
      const f = await fixture();
      const syncs = () =>
        f.t.run(async (ctx) =>
          (await ctx.db.system.query("_scheduled_functions").collect())
            .filter((job) => job.name.includes("updatePrTitle"))
            .map((job) => job.args[0]),
        );
      await rename(f, "Second title");
      const [first] = await syncs();
      meanwhile.set("prTitle", async () => {
        await rename(f, "Third title");
        const [, second] = await syncs();
        await f.t.action(internal.taskWorkflowActions.updatePrTitle, second);
      });
      await f.t.action(internal.taskWorkflowActions.updatePrTitle, first);
      expect(github.prTitle).toBe("Eva: Third title");
    },
    TIMEOUT_MS,
  );
});

describe("a pull request", () => {
  beforeEach(() => stubEnv("WEB_APP_URL", "https://eva.test"));

  async function unopened() {
    const f = await fixture();
    await f.t.run(async (ctx) => {
      const row = await ctx.db.query("pullRequests").unique();
      if (row) await ctx.db.delete(row._id);
    });
    return f;
  }
  const event = (f: Fixture, action: string, draft: boolean) =>
    f.t.mutation(internal.githubWebhook.handlePullRequestEvent, {
      prUrl: PR_URL,
      action,
      draft,
      headBranch: `eva/session-${f.sessionId}`,
      repoOwner: "vvedantb",
      repoName: "eva",
    });
  const syncTitles = async (f: Fixture) => {
    const jobs = await f.t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect())
        .filter((job) => job.name.includes("updatePrTitle"))
        .map((job) => job.args[0]),
    );
    for (const job of jobs) {
      await f.t.action(internal.taskWorkflowActions.updatePrTitle, job);
    }
  };
  const open = {
    session: async (f: Fixture) => {
      await f.t.action(internal.github.createDraftSessionPr, {
        sessionId: f.sessionId,
      });
    },
    "project task": async (f: Fixture) => {
      await f.asUser.action(api.taskWorkflowActions.createTaskPr, {
        sessionId: f.sessionId,
      });
    },
  };

  for (const kind of ["session", "project task"] as const) {
    test(
      `of a ${kind} renamed while it is created gets the new title`,
      async () => {
        const f = await unopened();
        meanwhile.set("prCreate", async () => {
          await f.asUser.mutation(api.sessions.update, {
            id: f.sessionId,
            title: "Second title",
          });
        });
        await open[kind](f);
        await syncTitles(f);
        expect(github.prTitle).toBe("Eva: Second title");
      },
      TIMEOUT_MS,
    );
  }

  test(
    "of a project renamed while it is created gets the new title",
    async () => {
      const f = await unopened();
      const projectId = await f.t.run((ctx) =>
        ctx.db.insert("projects", {
          repoId: f.repoId,
          userId: f.userId,
          title: "First title",
          rawInput: "First title",
          branchName: "eva/project",
        }),
      );
      meanwhile.set("prCreate", async () => {
        await f.asUser.mutation(api.projects.update, {
          id: projectId,
          title: "Second title",
        });
      });
      await f.asUser.action(api.taskWorkflowActions.createProjectPr, {
        projectId,
      });
      await syncTitles(f);
      expect(github.prTitle).toBe("Eva: Second title");
    },
    TIMEOUT_MS,
  );

  test(
    "sent for review while it is created is not shown as a draft",
    async () => {
      const f = await unopened();
      meanwhile.set("prCreate", async () => {
        await event(f, "opened", true);
        await event(f, "ready_for_review", false);
      });
      await open.session(f);
      const session = await f.t.run((ctx) => ctx.db.get(f.sessionId));
      expect(session?.prState).toBe("open");
    },
    TIMEOUT_MS,
  );
});

describe("restoring the workspace to before a turn", () => {
  async function revertable(f: Fixture) {
    return await f.t.run((ctx) =>
      ctx.db.insert("messages", {
        parentId: f.chatId,
        role: "assistant",
        content: "Done",
        timestamp: 1,
        beforeSha: "a".repeat(40),
        afterSha: "b".repeat(40),
      }),
    );
  }
  const revert = (f: Fixture, messageId: Id<"messages">) =>
    f.asUser.action(api.sandbox.revertSessionToTurn, {
      sessionId: f.sessionId,
      messageId,
    });
  const sendMessage = async (f: Fixture) => {
    await f.t.run(async (ctx) => {
      const turnId = await openSessionChatTurn(ctx, {
        chatId: f.chatId,
        sessionId: f.sessionId,
        streamingEntityId: String(f.chatId),
        model: DEFAULT_AI_MODEL,
        repoId: f.repoId,
      });
      await ctx.db.patch(f.chatId, {
        pendingTurn: {
          prompt: "Next",
          requestedAt: Date.now(),
          turnId,
          model: DEFAULT_AI_MODEL,
        },
      });
    });
  };
  const claim = async (f: Fixture) =>
    (
      await f.asUser.mutation(api._sessions.workflow.claimPendingTurn, {
        chatId: f.chatId,
        model: DEFAULT_AI_MODEL,
      })
    ).prompt;

  test(
    "stops when a turn opens during the checks",
    async () => {
      const f = await fixture();
      const messageId = await revertable(f);
      meanwhile.set("fetch", () => sendMessage(f));
      expect((await revert(f, messageId)).status).toBe("turn_open");
      expect(commands.some((command) => command.includes("read-tree"))).toBe(false);
    },
    TIMEOUT_MS,
  );

  test(
    "holds a turn sent during the restore until the files are back",
    async () => {
      const f = await fixture();
      const messageId = await revertable(f);
      let duringRestore: string | null = "not asked";
      meanwhile.set("readTree", async () => {
        await sendMessage(f);
        duringRestore = await claim(f);
      });
      expect((await revert(f, messageId)).status).toBe("restored");
      expect(duringRestore).toBeNull();
      expect(await claim(f)).toBe("Next");
    },
    TIMEOUT_MS,
  );
});
