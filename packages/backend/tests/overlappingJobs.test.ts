import { convexTest } from "convex-test";
import presenceTest from "@convex-dev/presence/test";
import workflowTest from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, mock, test, vi } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Octokit from "octokit";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import * as Contents from "../convex/_github/contents";
import * as GithubAuth from "../convex/githubAuth";
import * as Factory from "../convex/_sandbox/factory";
import * as RuntimeGit from "../convex/_sandbox_runtime/git";
import * as RuntimeHelpers from "../convex/_sandbox_runtime/helpers";
import * as EnvVarResolver from "../convex/envVarResolver";
import { encryptValue } from "../convex/encryption";
import { DEFAULT_AI_MODEL } from "../convex/validators";
import { onCommentWorkMerged } from "../convex/_projects/commentWork";
import { closeTurn, openSessionChatTurn } from "../convex/_chat/turnStore";
import { resolveProjectBranchName } from "../convex/_git/branchNames";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";
import { insertStandaloneSession } from "./_helpers/sessions";
import { createProjectSession, sessionAndChat } from "./_helpers/projectSessions";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|ada";

const nothing = async () => {};
const vercel = {
  created: 0,
  live: new Set<string>(),
  deletedSnapshots: new Array<string>(),
  duringCreate: nothing,
  credentialsRevoked: false,
  installs: 0,
  exec: async (_command: string) => "",
};
const github = {
  liveGrant: "grant-1",
  refreshes: 0,
  rejection: "",
  file: "",
  afterRead: nothing,
};

const vm = (id: string) => ({
  id,
  state: "running",
  createSnapshot: async () => ({ snapshotId: `snap-of-${id}` }),
  writeFile: nothing,
  exec: async (command: string) => ({
    exitCode: 0,
    output: await vercel.exec(command),
  }),
  delete: async () => {
    vercel.live.delete(id);
  },
});
const client = {
  get: async (id: string) => vm(id),
  deleteSnapshot: async (id: string) => {
    vercel.deletedSnapshots.push(id);
    return true;
  },
};
const credentials = { token: "t", teamId: "team", projectId: "project" };

const refreshGrant = async (grant: string) => {
  if (github.rejection !== "" || grant !== github.liveGrant) {
    throw Object.assign(
      new Error(github.rejection || "Incorrect token (bad_refresh_token)"),
      { status: 400 },
    );
  }
  github.refreshes += 1;
  github.liveGrant = `grant-${github.refreshes + 1}`;
  const next = github.liveGrant;
  await new Promise((resolve) => setTimeout(resolve, 20));
  return next;
};

const realOctokit = { ...Octokit };
mock.module("octokit", () => ({
  ...realOctokit,
  App: class {
    oauth = {
      refreshToken: async ({ refreshToken }: { refreshToken: string }) => ({
        authentication: {
          token: "access",
          refreshToken: await refreshGrant(refreshToken),
          expiresAt: "2999-01-01T00:00:00Z",
          refreshTokenExpiresAt: "2999-01-01T00:00:00Z",
        },
      }),
    };
  },
  Octokit: class {
    rest = { apps: {} };
    paginate = async () => [];
  },
}));

const skillRoot = ".claude/skills";
const realGithubAuth = { ...GithubAuth };
mock.module("../convex/githubAuth", () => ({
  ...realGithubAuth,
  getGitHubCredentials: () => ({
    appId: "1",
    privateKey: "key",
    clientId: "id",
    clientSecret: "secret",
  }),
  getInstallationOctokit: async () => ({
    rest: {
      repos: {
        getContent: async ({ path }: { path: string }) => {
          if (path === skillRoot) {
            return {
              data: [{ type: "dir", name: "ship", path: `${skillRoot}/ship` }],
            };
          }
          if (!path.startsWith(skillRoot)) {
            throw Object.assign(new Error("Not Found"), { status: 404 });
          }
          const text = `---\nname: ship\ndescription: ${github.file}\n---\nShip it`;
          await github.afterRead();
          return {
            data: {
              type: "file",
              sha: "sha",
              content: Buffer.from(text).toString("base64"),
            },
          };
        },
      },
    },
  }),
}));
const realContents = { ...Contents };
mock.module("../convex/_github/contents", () => ({
  ...realContents,
  readFileAtRef: async (_octokit: object, { path }: { path: string }) => {
    if (!path.endsWith("config.json")) return { contents: null, skipped: null };
    const contents = github.file;
    await github.afterRead();
    return { contents, skipped: null };
  },
}));

const realFactory = { ...Factory };
mock.module("../convex/_sandbox/factory", () => ({
  ...realFactory,
  getSandboxClient: () => client,
}));
const realResolver = { ...EnvVarResolver };
mock.module("../convex/envVarResolver", () => ({
  ...realResolver,
  resolveSandboxCredentials: async () => {
    if (vercel.credentialsRevoked) throw new Error("Vercel token revoked");
    return { credentials, sandboxEnvVars: {} };
  },
  tryResolveSandboxCredentials: async () => ({
    ok: true,
    credentials,
    sandboxEnvVars: {},
  }),
}));
const realHelpers = { ...RuntimeHelpers };
mock.module("../convex/_sandbox_runtime/helpers", () => ({
  ...realHelpers,
  getSandboxHandle: async (_ctx: object, _repoId: string, id: string) => vm(id),
  execHandle: async (_handle: object, command: string) =>
    await vercel.exec(command),
  resolveSandboxContext: async () => ({
    client,
    sandboxEnvVars: {},
    snapshotName: undefined,
  }),
}));
const realGit = { ...RuntimeGit };
mock.module("../convex/_sandbox_runtime/git", () => ({
  ...realGit,
  cloneRepoInto: nothing,
  installDependencies: async () => {
    vercel.installs += 1;
  },
  createSandboxAndPrepareRepo: async () => {
    vercel.created += 1;
    const id = `sbx_${vercel.created}`;
    vercel.live.add(id);
    const { duringCreate } = vercel;
    vercel.duringCreate = nothing;
    await duringCreate();
    return { sandbox: vm(id) };
  },
}));

beforeEach(() => {
  stubEnv("ENCRYPTION_KEY", "ab".repeat(32));
  stubEnv("CONVEX_SITE_URL", "https://eva.test");
  Object.assign(vercel, {
    created: 0,
    live: new Set(),
    deletedSnapshots: [],
    duringCreate: nothing,
    credentialsRevoked: false,
    installs: 0,
    exec: async () => "",
  });
  Object.assign(github, {
    liveGrant: "grant-1",
    refreshes: 0,
    rejection: "",
    file: "",
    afterRead: nothing,
  });
});
afterEach(() => {
  vi.useRealTimers();
  unstubAllEnvs();
});

async function fixture() {
  const t = convexTest(schema, modules);
  presenceTest.register(t);
  workflowTest.register(t);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const repo = { owner: "vvedantb", installationId: 1, connectedBy: userId };
    const repoId = await ctx.db.insert("githubRepos", {
      ...repo,
      name: "eva",
      seededSnapshotName: "seed-1",
    });
    const linkedId = await ctx.db.insert("githubRepos", { ...repo, name: "docs" });
    return { userId, repoId, linkedId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

async function runInShell(command: string) {
  const shell = Bun.spawn(["bash", "-lc", command], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const [output, errors, exitCode] = await Promise.all([
    new Response(shell.stdout).text(),
    new Response(shell.stderr).text(),
    shell.exited,
  ]);
  if (exitCode !== 0) throw new Error(`exit ${exitCode}: ${errors}`);
  return output;
}

const sessionWithSandbox = (f: Fixture) =>
  f.t.run((ctx) =>
    insertStandaloneSession(ctx.db, {
      repoId: f.repoId,
      userId: f.userId,
      title: "Two repos",
      status: "active",
      sandboxId: "sbx_1",
    }),
  );

describe("a linked repo", () => {
  const linkDocs = async (setup: {
    installDependencies: boolean;
    devCommand?: string;
    devPort?: number;
  }) => {
    const f = await fixture();
    const sessionId = await sessionWithSandbox(f);
    const sessionRepoId = await f.t.run((ctx) =>
      ctx.db.insert("sessionRepos", {
        sessionId,
        repoId: f.linkedId,
        installationId: 1,
        owner: "vvedantb",
        name: "docs",
        path: "/tmp/workspace/docs",
        branchName: "eva/session-1",
        baseBranch: "main",
        ...setup,
      }),
    );
    return () =>
      f.t.action(internal.sandbox.prepareLinkedRepo, {
        sessionId,
        sessionRepoId,
        sandboxId: "sbx_1",
        repoId: f.repoId,
      });
  };

  test(
    "whose first setup died still gets its dev server",
    async () => {
      const prepare = await linkDocs({
        installDependencies: false,
        devCommand: "pnpm dev",
        devPort: 4000,
      });
      let launches = 0;
      vercel.exec = async (command) => {
        if (command.includes("tmux send-keys")) launches += 1;
        return command.includes("/.git ") || command.includes("show-ref")
          ? "yes"
          : "free";
      };
      await prepare();
      expect(launches).toBe(1);
      await prepare();
      expect(launches).toBe(1);
    },
    TIMEOUT_MS,
  );

  test(
    "whose first setup died keeps its pushed work and finishes its install",
    async () => {
      const dir = mkdtempSync(join(tmpdir(), "linked-repo-"));
      const docs = `${dir}/workspace/docs`;
      const commit =
        "git -c user.name=Ada -c user.email=ada@example.test commit -q --allow-empty -m";
      await runInShell(
        [
          `git init -q --bare -b main ${dir}/origin.git`,
          `git clone -q ${dir}/origin.git ${dir}/earlier`,
          `cd ${dir}/earlier`,
          "git checkout -q -B main",
          `${commit} base`,
          "git push -q origin main",
          "git checkout -q -b eva/session-1",
          `${commit} "earlier work"`,
          "git push -q origin eva/session-1",
          `git clone -q ${dir}/origin.git ${docs}`,
          `mkdir -p ${docs}/node_modules/half-written`,
        ].join(" && "),
      );
      vercel.exec = async (command) =>
        command.includes("/tmp/workspace/docs")
          ? await runInShell(command.replaceAll("/tmp/", `${dir}/`))
          : "";
      const prepare = await linkDocs({ installDependencies: true });
      await prepare();
      const head = await runInShell(
        `cd ${docs} && git branch --show-current && git log -1 --format=%s`,
      );
      rmSync(dir, { recursive: true, force: true });
      expect({ head: head.trim(), installs: vercel.installs }).toEqual({
        head: "eva/session-1\nearlier work",
        installs: 1,
      });
    },
    TIMEOUT_MS,
  );
});

test(
  "stopping the editor ends it and reports success",
  async () => {
    const f = await fixture();
    await sessionWithSandbox(f);
    const uniqueName = `ode-server-${crypto.randomUUID()}`;
    const editor = Bun.spawn(["bash", "-c", `exec -a c${uniqueName} sleep 60`]);
    const isListed = `pgrep -f '[c]${uniqueName}' || true`;
    while ((await runInShell(isListed)).trim() !== `${editor.pid}`) {
      await Bun.sleep(20);
    }
    vercel.exec = async (command) =>
      await runInShell(command.replaceAll("ode-server", uniqueName));
    const result = await f.asUser.action(api.sandbox.toggleCodeServer, {
      sandboxId: "sbx_1",
      repoId: f.repoId,
      action: "stop",
    });
    await editor.exited;
    expect({ result, endedBy: editor.signalCode }).toEqual({
      result: { success: true, message: "Stopped" },
      endedBy: "SIGTERM",
    });
  },
  TIMEOUT_MS,
);

describe("a poll of the seed run", () => {
  const poll = async (files: Record<string, string>) => {
    const f = await fixture();
    const dir = mkdtempSync(join(tmpdir(), "seed-poll-"));
    for (const [name, text] of Object.entries(files)) {
      writeFileSync(join(dir, name), text);
    }
    vercel.exec = async (command) => {
      const shell = Bun.spawn(
        ["bash", "-lc", command.replaceAll("/tmp/", `${dir}/`)],
        { stdout: "pipe", stderr: "ignore" },
      );
      return await new Response(shell.stdout).text();
    };
    return await f.t.action(internal.snapshotActions.pollSeedRun, {
      repoId: f.repoId,
      sandboxId: "sbx_1",
    });
  };
  const log = "SEEDRUN-STAGE:install\n";

  test(
    "says the run failed when its script was killed",
    async () => {
      expect(
        await poll({ "seedrun.sh": "#!/bin/bash", "seedrun.log": log }),
      ).toEqual({ state: "failed:exited", stage: "install" });
    },
    TIMEOUT_MS,
  );

  test(
    "keeps the end the script reported",
    async () => {
      const script = { "seedrun.sh": "#!/bin/bash" };
      expect(
        await poll({ ...script, "seedrun.log": log, ".seedrun-done": "" }),
      ).toEqual({ state: "done", stage: "install" });
      expect(
        await poll({ ...script, "seedrun.log": `${log}SEEDRUN-FAILED:seed-0\n` }),
      ).toEqual({ state: "failed:seed-0", stage: "install" });
      expect(await poll(script)).toEqual({
        state: "failed:exited-no-log",
        stage: null,
      });
    },
    TIMEOUT_MS,
  );
});

describe("a snapshot build's prep VM", () => {
  async function runningBuild(f: Fixture, startedAt: number) {
    return await f.t.run(async (ctx) => {
      const repoSnapshotId = await ctx.db.insert("repoSnapshots", {
        repoId: f.repoId,
        schedule: "manual",
        createdAt: 0,
        updatedAt: 0,
      });
      const buildId = await ctx.db.insert("snapshotBuilds", {
        repoSnapshotId,
        status: "running",
        triggeredBy: "manual",
        logs: "",
        startedAt,
      });
      return { repoSnapshotId, buildId };
    });
  }
  const settle = async (f: Fixture) => {
    vi.advanceTimersByTime(1);
    await f.t.finishInProgressScheduledFunctions();
  };

  test(
    "clean-up that loses the credentials still lets the build record its error",
    async () => {
      const f = await fixture();
      vercel.credentialsRevoked = true;
      const cleanUp = f.t.action(internal.snapshotActions.deleteSeedPrepSandbox, {
        repoId: f.repoId,
        sandboxId: "sbx_1",
      });
      expect(await cleanUp).toBeNull();
    },
    TIMEOUT_MS,
  );

  test(
    "is deleted when the build is cancelled while it runs",
    async () => {
      vi.useFakeTimers({ toFake: ["setTimeout"] });
      const f = await fixture();
      const { buildId } = await runningBuild(f, Date.now());
      await f.t.action(internal.snapshotActions.createSeedPrepSandbox, {
        repoId: f.repoId,
        buildId,
      });
      expect([...vercel.live]).toEqual(["sbx_1"]);
      await f.asUser.mutation(api.repoSnapshots.cancelBuild, { buildId });
      await settle(f);
      expect([...vercel.live]).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "is deleted when the build is cancelled while Vercel creates it",
    async () => {
      vi.useFakeTimers({ toFake: ["setTimeout"] });
      const f = await fixture();
      const { buildId } = await runningBuild(f, Date.now());
      vercel.duringCreate = async () => {
        await f.asUser.mutation(api.repoSnapshots.cancelBuild, { buildId });
      };
      const created = await f.t.action(
        internal.snapshotActions.createSeedPrepSandbox,
        { repoId: f.repoId, buildId },
      );
      await settle(f);
      expect(created.ok).toBe(false);
      expect([...vercel.live]).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "is deleted when a new build replaces one that stopped without a result",
    async () => {
      vi.useFakeTimers({ toFake: ["setTimeout"] });
      const f = await fixture();
      const { buildId, repoSnapshotId } = await runningBuild(f, 0);
      await f.t.action(internal.snapshotActions.createSeedPrepSandbox, {
        repoId: f.repoId,
        buildId,
      });
      await f.asUser.mutation(api.repoSnapshots.startBuild, { repoSnapshotId });
      await settle(f);
      expect(vercel.live.has("sbx_1")).toBe(false);
    },
    TIMEOUT_MS,
  );

  test(
    "is kept while its build still works, however long that takes",
    async () => {
      vi.useFakeTimers({ toFake: ["setTimeout"] });
      const f = await fixture();
      const { repoSnapshotId } = await f.t.run(async (ctx) => ({
        repoSnapshotId: await ctx.db.insert("repoSnapshots", {
          repoId: f.repoId,
          schedule: "manual",
          createdAt: 0,
          updatedAt: 0,
        }),
      }));
      const buildId = await f.asUser.mutation(api.repoSnapshots.startBuild, {
        repoSnapshotId,
      });
      await f.t.run((ctx) =>
        ctx.db.patch(buildId, { startedAt: Date.now() - 52 * 60_000 }),
      );
      await f.t.mutation(internal.repoSnapshots.triggerScheduledBuild, {
        repoSnapshotId,
      });
      expect((await f.t.run((ctx) => ctx.db.get(buildId)))?.status).toBe("running");
    },
    TIMEOUT_MS,
  );
});

test(
  "a group snapshot built from an old primary snapshot never replaces a newer one",
  async () => {
    const f = await fixture();
    const groupId = await f.t.run((ctx) =>
      ctx.db.insert("repoGroups", {
        name: "Both",
        createdBy: f.userId,
        primaryRepoId: f.repoId,
        linkedRepoIds: [f.linkedId],
        installDependencies: false,
        createdAt: 0,
      }),
    );
    const build = () =>
      f.t.action(internal.repoGroupsActions.buildGroupSnapshot, { groupId });
    vercel.duringCreate = async () => {
      await f.t.run((ctx) =>
        ctx.db.patch(f.repoId, { seededSnapshotName: "seed-2" }),
      );
      await build();
    };
    await build();
    expect(
      await f.t.query(internal.repoGroups.getGroupSnapshotForBoot, { groupId }),
    ).toBe("snap-of-sbx_2");
    expect(vercel.deletedSnapshots).toEqual(["snap-of-sbx_1"]);
  },
  TIMEOUT_MS,
);

describe("a single-use refresh token", () => {
  async function githubLogin(f: Fixture) {
    await f.t.run((ctx) =>
      ctx.db.insert("githubUserTokens", {
        userId: f.userId,
        accessToken: encryptValue("expired"),
        accessTokenExpiresAt: 0,
        refreshToken: encryptValue("grant-1"),
        refreshTokenExpiresAt: Date.now() + 86_400_000,
        createdAt: 0,
        updatedAt: 0,
      }),
    );
    return () => f.asUser.action(api.github.listRepos, { installationId: 99 });
  }

  test(
    "is spent once when two GitHub requests need it",
    async () => {
      const f = await fixture();
      const listRepos = await githubLogin(f);
      expect(await Promise.all([listRepos(), listRepos()])).toEqual([[], []]);
      expect(github.refreshes).toBe(1);
    },
    TIMEOUT_MS,
  );

  test(
    "that GitHub no longer accepts asks the person to connect again",
    async () => {
      const f = await fixture();
      const listRepos = await githubLogin(f);
      github.rejection = "The refresh token is incorrect (bad_refresh_token)";
      await expect(listRepos()).rejects.toThrow("GitHub authorization required");
    },
    TIMEOUT_MS,
  );

  test(
    "is spent once when two turns need the same connector",
    async () => {
      const f = await fixture();
      await f.t.run(async (ctx) => {
        const teamId = await ctx.db.insert("teams", {
          name: "Team",
          createdBy: f.userId,
          createdAt: 0,
        });
        await ctx.db.patch(f.repoId, { teamId });
        await ctx.db.insert("connectedAccounts", {
          userId: f.userId,
          teamId,
          provider: "linear",
          actor: "user",
          accessToken: encryptValue("expired"),
          accessTokenExpiresAt: 0,
          refreshToken: encryptValue("grant-1"),
          createdAt: 0,
          updatedAt: 0,
        });
      });
      const realFetch = globalThis.fetch;
      globalThis.fetch = Object.assign(
        async (_url: RequestInfo | URL, init?: RequestInit) => {
          const grant = new URLSearchParams(String(init?.body)).get("refresh_token");
          try {
            return Response.json({
              access_token: "access",
              refresh_token: await refreshGrant(grant ?? ""),
              expires_in: 3600,
            });
          } catch {
            return new Response("invalid_grant", { status: 400 });
          }
        },
        { preconnect: realFetch.preconnect },
      );
      try {
        const launch = () =>
          f.t.action(internal._connectors.resolve.resolveLaunchEnv, {
            repoId: f.repoId,
            gateway: { baseUrl: "https://eva.test", auth: "Bearer x" },
          });
        const envs = await Promise.all([launch(), launch()]);
        expect(envs.map((env) => Object.keys(env))).toEqual([
          ["EVA_CONNECTOR_MCP"],
          ["EVA_CONNECTOR_MCP"],
        ]);
        expect(github.refreshes).toBe(1);
      } finally {
        globalThis.fetch = realFetch;
      }
    },
    TIMEOUT_MS,
  );
});

describe("two syncs of one repo that overlap", () => {
  const overlap = async (sync: () => Promise<unknown>, older: string, newer: string) => {
    github.file = older;
    github.afterRead = async () => {
      github.afterRead = nothing;
      await new Promise((resolve) => setTimeout(resolve, 5));
      github.file = newer;
      await sync();
    };
    await sync();
  };
  const config = (command: string) =>
    JSON.stringify({ version: 1, apps: [{ path: "", startup: [command] }] });

  test(
    "keep the newer .eva/config.json",
    async () => {
      const f = await fixture();
      await overlap(
        () =>
          f.t.action(internal._evaConfig.sync.syncEvaConfig, { repoId: f.repoId }),
        config("old"),
        config("new"),
      );
      const repo = await f.t.run((ctx) => ctx.db.get(f.repoId));
      expect(repo?.startupCommands).toEqual(["new"]);
    },
    TIMEOUT_MS,
  );

  test(
    "keep the newer skills",
    async () => {
      const f = await fixture();
      await overlap(
        () =>
          f.t.action(internal._repoSkills.sync.syncRepoInternal, {
            repoId: f.repoId,
          }),
        "old",
        "new",
      );
      const skills = await f.t.run((ctx) => ctx.db.query("repoSkills").collect());
      expect(skills.map((skill) => skill.description)).toEqual(["new"]);
    },
    TIMEOUT_MS,
  );
});

describe("a project task", () => {
  async function projectTask(f: Fixture) {
    return await f.t.run(async (ctx) => {
      const projectId = await ctx.db.insert("projects", {
        repoId: f.repoId,
        userId: f.userId,
        title: "Project",
        rawInput: "Project",
        numId: 1,
      });
      const sessionId = await createProjectSession(ctx, {
        repoId: f.repoId,
        projectId,
        title: "Filters",
        workStatus: "in_progress",
        approvedAt: 1,
        createdBy: f.userId,
      });
      const { mainChat } = await sessionAndChat(ctx, sessionId);
      return { projectId, sessionId, chatId: mainChat._id };
    });
  }

  test(
    "is in the preview only once a sync that includes its merge is ready",
    async () => {
      const f = await fixture();
      const { projectId, sessionId, chatId } = await projectTask(f);
      const linkId = await f.t.run(async (ctx) => {
        const commentId = await ctx.db.insert("messages", {
          parentId: chatId,
          role: "user",
          content: "Bigger button",
          timestamp: 0,
        });
        await ctx.db.patch(projectId, {
          preview: { kind: "syncing", attempt: 1, startedAt: 0 },
        });
        return await ctx.db.insert("previewCommentTasks", {
          commentId,
          sessionId,
          linkedAt: 0,
          stage: { kind: "building" },
        });
      });
      const ready = (attempt: number, commit: string) =>
        f.t.mutation(internal._projects.preview.finishPreviewSync, {
          projectId,
          attempt,
          outcome: { kind: "ready", commit },
        });
      const stage = () =>
        f.t.run(async (ctx) => (await ctx.db.get(linkId))?.stage?.kind);

      await f.t.run(async (ctx) => {
        const project = await ctx.db.get(projectId);
        if (!project) throw new Error("project missing");
        await onCommentWorkMerged(ctx, {
          sessionId,
          projectId,
          baseBranch: resolveProjectBranchName(projectId, project),
          mergeCommit: "merge",
        });
      });
      await ready(1, "before-the-merge");
      expect(await stage()).toBe("merged");

      await f.t.run((ctx) =>
        ctx.db.patch(projectId, {
          preview: { kind: "syncing", attempt: 2, startedAt: 0 },
        }),
      );
      await ready(2, "merge");
      expect(await stage()).toBe("in_preview");
    },
    TIMEOUT_MS,
  );

  test(
    "holds each turn's wake for that turn's own captures",
    async () => {
      vi.useFakeTimers({ toFake: ["setTimeout"] });
      const f = await fixture();
      const { projectId, sessionId, chatId } = await projectTask(f);
      const endTurn = (content: string): Promise<Id<"turns">> =>
        f.t.run(async (ctx) => {
          const placeholderMessageId = await ctx.db.insert("messages", {
            parentId: chatId,
            role: "assistant",
            content,
            timestamp: Date.now(),
          });
          const turnId = await openSessionChatTurn(ctx, {
            chatId,
            sessionId,
            streamingEntityId: String(chatId),
            placeholderMessageId,
            model: DEFAULT_AI_MODEL,
            repoId: f.repoId,
          });
          const turn = await ctx.db.get(turnId);
          if (!turn) throw new Error("turn missing");
          await closeTurn(ctx, turn, "done");
          return turnId;
        });
      const first = await endTurn("First");
      const second = await endTurn("Second");
      const storageId = await f.t.run((ctx) =>
        ctx.storage.store(new Blob(["png"], { type: "image/png" })),
      );
      await f.t.mutation(internal.messages.updateLastInternal, {
        parentId: chatId,
        turnId: first,
        mediaStorageIds: [storageId],
        mediaNames: { [storageId]: "first.png" },
      });
      const wakes = await f.t.run(async (ctx) =>
        (await ctx.db.query("projectCoordinatorWakes").collect())
          .filter((wake) => wake.projectId === projectId)
          .map((wake) => ({
            key: wake.key,
            held: wake.captureHold !== undefined,
            named: wake.text.includes("first.png"),
          })),
      );
      expect(wakes).toEqual([
        { key: `turn_end:${first}`, held: false, named: true },
        { key: `turn_end:${second}`, held: true, named: false },
      ]);
    },
    TIMEOUT_MS,
  );
});
