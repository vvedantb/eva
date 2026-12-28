import { convexTest } from "convex-test";
import presenceTest from "@convex-dev/presence/test";
import workflowTest from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, mock, test, vi } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConvexError } from "convex/values";
import * as Octokit from "octokit";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { GITHUB_AUTH_REQUIRED, isGitHubAuthRequiredError } from "../convex/_github/authErrors";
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
  exec: async (_command: string) => "",
  script: "",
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
  writeFile: async (_path: string, content: string | Uint8Array) => {
    vercel.script = String(content);
  },
  execDetached: nothing,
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
const credentials = { token: "t", teamId: "team", projectId: "project", missing: null };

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
    hook = { error: () => {} };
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
async function sandboxCredentials() {
  if (vercel.credentialsRevoked) throw new Error("Vercel token revoked");
  return credentials;
}

mock.module("../convex/envVarResolver", () => ({
  ...realResolver,
  resolveSandboxCredentialsOnly: sandboxCredentials,
  resolveSandboxCredentials: async () => ({ credentials: await sandboxCredentials(), sandboxEnvVars: {} }),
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
  installDependencies: nothing,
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

test(
  "a linked repo whose first setup died still gets its dev server",
  async () => {
    const f = await fixture();
    const { sessionId, sessionRepoId } = await f.t.run(async (ctx) => {
      const sessionId = await insertStandaloneSession(ctx.db, {
        repoId: f.repoId,
        userId: f.userId,
        title: "Two repos",
        status: "active",
        sandboxId: "sbx_1",
      });
      const sessionRepoId = await ctx.db.insert("sessionRepos", {
        sessionId,
        repoId: f.linkedId,
        installationId: 1,
        owner: "vvedantb",
        name: "docs",
        path: "/tmp/workspace/docs",
        branchName: "eva/session-1",
        baseBranch: "main",
        installDependencies: false,
        devCommand: "pnpm dev",
        devPort: 4000,
      });
      return { sessionId, sessionRepoId };
    });
    let launches = 0;
    vercel.exec = async (command) => {
      if (command.includes("tmux send-keys")) launches += 1;
      return command.includes("/.git ") || command.includes("show-ref")
        ? "yes"
        : "free";
    };
    const prepare = () =>
      f.t.action(internal.sandbox.prepareLinkedRepo, {
        sessionId,
        sessionRepoId,
        sandboxId: "sbx_1",
        repoId: f.repoId,
      });
    await prepare();
    expect(launches).toBe(1);
    await prepare();
    expect(launches).toBe(1);
  },
  TIMEOUT_MS,
);

function bashTempDir(prefix: string) {
  return mkdtempSync(join(tmpdir(), prefix)).replaceAll("\\", "/");
}

describe("a poll of the seed run", () => {
  const poll = async (files: Record<string, string>) => {
    const f = await fixture();
    const dir = bashTempDir("seed-poll-");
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
      ).toEqual({ state: "failed:exited", stage: "install", warning: null });
    },
    TIMEOUT_MS,
  );

  test(
    "keeps the end the script reported",
    async () => {
      const script = { "seedrun.sh": "#!/bin/bash" };
      expect(
        await poll({ ...script, "seedrun.log": log, ".seedrun-done": "" }),
      ).toEqual({ state: "done", stage: "install", warning: null });
      expect(
        await poll({ ...script, "seedrun.log": `${log}SEEDRUN-FAILED:seed-0\n` }),
      ).toEqual({ state: "failed:seed-0", stage: "install", warning: null });
      expect(
        await poll({ ...script, "seedrun.log": `${log}SEEDRUN-WARN:stop-3\n`, ".seedrun-done": "" }),
      ).toEqual({ state: "done", stage: "install", warning: "stop-3" });
      expect(await poll(script)).toEqual({
        state: "failed:exited-no-log",
        stage: null,
        warning: null,
      });
    },
    TIMEOUT_MS,
  );
});

describe("a command that fails while an app is prepared", () => {
  const writeScript = async (
    commands: { backgroundCommands?: string[]; startupCommands?: string[]; stopCommands?: string[] },
    onComputer: boolean,
  ) => {
    const f = await fixture();
    await f.t.run((ctx) => ctx.db.patch(f.repoId, commands));
    vercel.exec = async () => "WROTE";
    await f.t.action(internal.snapshotActions.launchSeedRun, {
      repoId: f.repoId,
      sandboxId: "sbx_1",
      branch: "main",
      buildCommands: [],
      seedCommands: [],
      onComputer,
    });
    return vercel.script;
  };
  const prepare = async (
    database: string,
    { onComputer = true, tookSeconds = 0 }: { onComputer?: boolean; tookSeconds?: number } = {},
  ) => {
    const waitForDatabase =
      'for i in $(seq 1 50); do grep -q "database ready" /tmp/bg-0.log && exit 0; grep -q "start failed" /tmp/bg-0.log && exit 1; sleep 0.1; done; exit 1';
    const script = await writeScript(
      {
        backgroundCommands: [database, "echo again >> /tmp/finished"],
        startupCommands: [waitForDatabase],
      },
      onComputer,
    );
    const dir = bashTempDir("startup-retry-");
    writeFileSync(join(dir, "bg-cmd-0.sh"), `echo start >> ${dir}/starts\n${database}\n`);
    writeFileSync(join(dir, "bg-0.exit"), "1\n");
    writeFileSync(join(dir, "bg-0.log"), "database start failed\n");
    writeFileSync(join(dir, "bg-1.exit"), "0\n");
    writeFileSync(join(dir, "starts"), "");
    const stage = (name: string) => script.indexOf(`echo "SEEDRUN-STAGE:${name}"`);
    const startup = script
      .slice(stage("startup-post-daemon"), stage("seed-commands"))
      .replaceAll("/tmp/", `${dir}/`)
      .replace(/sleep 30/g, "sleep 0.2");
    const shell = Bun.spawnSync([
      "bash",
      "-c",
      `SECONDS=${tookSeconds}\n${startup}\necho NEXT-STEP`,
    ]);
    return {
      log: shell.stdout.toString(),
      starts: readFileSync(join(dir, "starts"), "utf8").split("\n").length - 1,
      finishedRanAgain: existsSync(join(dir, "finished")),
    };
  };
  const failing = 'echo "database start failed"; exit 1';
  const warning = "SEEDRUN-WARN:startup-post-0";

  test(
    "passes on a computer after the database that failed starts again",
    async () => {
      const { log, starts, finishedRanAgain } = await prepare('echo "database ready"; sleep 1');
      expect(starts).toBe(1);
      expect(finishedRanAgain).toBe(false);
      expect(log).not.toContain(warning);
      expect(log).toContain("NEXT-STEP");
    },
    TIMEOUT_MS,
  );

  test(
    "leaves a warning on a computer after three tries, or after one when it took long already",
    async () => {
      const inTime = await prepare(failing);
      expect(inTime.starts).toBe(2);
      expect(inTime.log.split(warning)).toHaveLength(2);
      expect(inTime.log).toContain("NEXT-STEP");
      const late = await prepare(failing, { tookSeconds: 3_600 });
      expect(late.starts).toBe(0);
      expect(late.log).toContain(warning);
      expect(late.log).toContain("NEXT-STEP");
    },
    TIMEOUT_MS,
  );

  test(
    "ends a build in the cloud at once",
    async () => {
      const { log, starts } = await prepare(failing, { onComputer: false });
      expect(starts).toBe(0);
      expect(log).toContain("SEEDRUN-FAILED:startup-post-0");
      expect(log).not.toContain("NEXT-STEP");
    },
    TIMEOUT_MS,
  );

  test(
    "a stop command ends a build in the cloud, but not the preparation of a computer",
    async () => {
      for (const onComputer of [true, false]) {
        const script = await writeScript({ stopCommands: ["exit 1"] }, onComputer);
        const dir = bashTempDir("stop-fails-");
        const end = script.slice(script.indexOf("( exit 1 )")).replaceAll("/tmp/", `${dir}/`);
        Bun.spawnSync(["bash", "-c", end]);
        expect(existsSync(join(dir, ".seedrun-done"))).toBe(onComputer);
      }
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
    await f.t.run(async (ctx) =>
      ctx.db.insert("githubUserTokens", {
        userId: f.userId,
        accessToken: await encryptValue("expired"),
        accessTokenExpiresAt: 0,
        refreshToken: await encryptValue("grant-1"),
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
      const rejection = await listRepos().then(
        () => undefined,
        (err: unknown) => err,
      );
      expect(rejection).toBeInstanceOf(ConvexError);
      if (!(rejection instanceof ConvexError)) throw new Error("expected ConvexError");
      expect(rejection.data).toBe(GITHUB_AUTH_REQUIRED);
      expect(isGitHubAuthRequiredError(rejection)).toBe(true);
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
          accessToken: await encryptValue("expired"),
          accessTokenExpiresAt: 0,
          refreshToken: await encryptValue("grant-1"),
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
