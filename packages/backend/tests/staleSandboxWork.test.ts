import { convexTest } from "convex-test";
import presenceTest from "@convex-dev/presence/test";
import workflowTest from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, mock, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import * as EnvVarResolver from "../convex/envVarResolver";
import * as RuntimeGit from "../convex/_sandbox_runtime/git";
import * as RuntimeHelpers from "../convex/_sandbox_runtime/helpers";
import * as Async from "../convex/_shared/async";
import {
  requestSessionSandboxStart,
  requestSessionSandboxStop,
} from "../convex/_sessions/sandbox";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|ada";

const nothing = async () => {};
const vercel = {
  stopped: new Array<string>(),
  deleted: new Array<string>(),
  duringStop: nothing,
  duringPrepare: nothing,
  duringCreate: nothing,
  reachable: false,
  resumes: false,
  announces: false,
  opened: new Array<string>(),
};

const handle = (id: string) => ({
  id,
  state: "stopping",
  refresh: async () => {
    await vercel.duringStop();
  },
  stop: async () => {
    vercel.stopped.push(id);
  },
  delete: async () => {
    vercel.deleted.push(id);
  },
  exec: async () => ({ exitCode: 0, output: "" }),
  execDetached: nothing,
  writeFile: nothing,
});

const realHelpers = { ...RuntimeHelpers };
mock.module("../convex/_sandbox_runtime/helpers", () => ({
  ...realHelpers,
  getSandboxHandle: async (_ctx: object, _repoId: string, id: string) =>
    handle(id),
  resolveSandboxClientOnly: async () => {
    await vercel.duringPrepare();
    if (!vercel.reachable) throw new Error("exec failed: the VM is gone");
    return {
      get: async (id: string) => {
        vercel.opened.push(id);
        if (vercel.resumes) return { ...handle(id), state: "running" };
        throw new Error("exec failed: the VM is busy");
      },
    };
  },
  resolveSandboxContext: async () => ({ client: {}, sandboxEnvVars: {} }),
}));
const realGit = { ...RuntimeGit };
mock.module("../convex/_sandbox_runtime/git", () => ({
  ...realGit,
  createSandboxAndPrepareRepo: async (
    ...args: Parameters<typeof realGit.createSandboxAndPrepareRepo>
  ) => {
    const onSandboxAcquired: ((sandbox: { id: string }) => Promise<void>) | undefined = args[8];
    if (vercel.announces) await onSandboxAcquired?.({ id: "sbx_job" });
    await vercel.duringCreate();
    return { sandbox: handle("sbx_job") };
  },
  restoreRuntimeCredentials: nothing,
  getUserCheckedOutBranch: async () => "feature",
}));
const realResolver = { ...EnvVarResolver };
mock.module("../convex/envVarResolver", () => ({
  ...realResolver,
  resolveSandboxCredentialsOnly: async () => ({
    newOn: "vercel",
    computers: null,
    available: [
      { kind: "vercel", token: "t", teamId: "team", projectId: "project" },
    ],
  }),
}));
mock.module("@vercel/sandbox", () => ({
  Sandbox: {
    list: async () => [{ name: "sbx_1", status: "running", updatedAt: 0 }],
  },
}));

beforeEach(() => {
  vi.useFakeTimers();
  vercel.stopped = [];
  vercel.deleted = [];
  vercel.duringStop = nothing;
  vercel.duringPrepare = nothing;
  vercel.duringCreate = nothing;
  vercel.reachable = false;
  vercel.resumes = false;
  vercel.announces = false;
  vercel.opened = [];
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function fixture(status: "closed" | "active") {
  const t = convexTest(schema, modules);
  presenceTest.register(t);
  workflowTest.register(t);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    await ctx.db.insert("appSettings", {
      sandboxAutoStopEnabled: false,
      sandboxAutoStopTime: "22:00",
      sandboxAutoStopTimeZone: "UTC",
      sandboxIdlePauseMode: "on",
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Fix the login bug",
      status,
      sandboxId: "sbx_1",
      branchName: "eva/session-1",
    });
    const automationId = await ctx.db.insert("automations", {
      repoId,
      title: "Nightly audit",
      description: "Audit the repo",
      cronSchedule: "",
      enabled: true,
      sendEmail: false,
      createdBy: userId,
      createdAt: 0,
      updatedAt: 0,
    });
    const runId = await ctx.db.insert("automationRuns", {
      automationId,
      repoId,
      status: "running",
      startedAt: 0,
      acknowledged: false,
      activeWorkflowId: "wf_run",
    });
    return { repoId, sessionId, runId };
  });
  const session = () => t.run(async (ctx) => ctx.db.get(ids.sessionId));
  const pressStart = () =>
    t.run(async (ctx) => {
      const row = await ctx.db.get(ids.sessionId);
      if (row) await requestSessionSandboxStart(ctx, row);
    });
  const pressStop = () =>
    t.run((ctx) => requestSessionSandboxStop(ctx, ids.sessionId));
  const start = (startAttempt: number) => ({
    sessionId: ids.sessionId,
    existingSandboxId: "sbx_1",
    installationId: 1,
    repoOwner: "vvedantb",
    repoName: "eva",
    branchName: "eva/session-1",
    baseBranch: "main",
    repoId: ids.repoId,
    startAttempt,
  });
  const earlyReady = (startAttempt: number) =>
    t.mutation(internal.sessions.sandboxReady, {
      sessionId: ids.sessionId,
      startAttempt,
      sandboxId: "sbx_1",
      branchName: "eva/session-1",
      isNew: false,
      markServicesPending: true,
    });
  const warnings = () =>
    t.run(async (ctx) =>
      (await ctx.db.query("messages").collect()).filter(
        (message) => message.alertTone === "warning",
      ),
    );
  return { t, ...ids, session, pressStart, pressStop, start, earlyReady, warnings };
}

describe("a stop decided before a restart", () => {
  test(
    "a duplicate stop leaves a restarted sandbox running",
    async () => {
      const f = await fixture("active");
      const stop = {
        sessionId: f.sessionId,
        sandboxId: "sbx_1",
        repoId: f.repoId,
        startAttempt: 0,
      };
      await f.pressStop();
      await f.t.action(internal._sessions.sandbox.finalizeStopSandbox, stop);
      expect((await f.session())?.status).toBe("closed");
      expect(vercel.stopped).toEqual(["sbx_1"]);

      await f.pressStart();
      await f.t.action(internal._sessions.sandbox.finalizeStopSandbox, stop);
      expect(vercel.stopped).toEqual(["sbx_1"]);

      await f.pressStop();
      await f.t.mutation(internal._sessions.sandbox.markSandboxClosed, {
        sessionId: f.sessionId,
        startAttempt: 0,
      });
      expect((await f.session())?.status).toBe("stopping");
    },
    TIMEOUT_MS,
  );

  test(
    "the leak sweep stops a VM nobody wants",
    async () => {
      const f = await fixture("closed");
      await f.t.action(internal.sandboxLeakSweep.run, {});
      expect(vercel.stopped).toEqual(["sbx_1"]);
    },
    TIMEOUT_MS,
  );

  test(
    "the leak sweep leaves a sandbox that was started while it worked",
    async () => {
      const f = await fixture("closed");
      vercel.duringStop = f.pressStart;
      await f.t.action(internal.sandboxLeakSweep.run, {});
      expect((await f.session())?.status).toBe("starting");
      expect(vercel.stopped).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "a failed start stops its VM",
    async () => {
      const f = await fixture("closed");
      await f.pressStart();
      await f.t.action(internal.sandbox.startSessionSandbox, f.start(1));
      expect(vercel.stopped).toEqual(["sbx_1"]);
      expect((await f.session())?.status).toBe("closed");
    },
    TIMEOUT_MS,
  );

  test(
    "a failed start leaves the VM of a newer start running",
    async () => {
      const f = await fixture("closed");
      await f.pressStart();
      vercel.duringStop = f.pressStart;
      await f.t.action(internal.sandbox.startSessionSandbox, f.start(1));
      expect((await f.session())?.sandboxStartAttempt).toBe(2);
      expect(vercel.stopped).toEqual([]);
    },
    TIMEOUT_MS,
  );
});

test(
  "a superseded start that fails late does not touch the newer start",
  async () => {
    const f = await fixture("closed");
    await f.pressStart();
    vercel.duringPrepare = async () => {
      await f.earlyReady(1);
      await f.pressStop();
      await f.t.mutation(internal._sessions.sandbox.markSandboxClosed, {
        sessionId: f.sessionId,
        startAttempt: 1,
      });
      await f.pressStart();
      await f.earlyReady(2);
    };
    await f.t.action(internal.sandbox.startSessionSandbox, f.start(1));
    const session = await f.session();
    expect(session?.status).toBe("active");
    expect(session?.sandboxServicesPending).toBe(true);
    expect(await f.warnings()).toEqual([]);
    expect(vercel.stopped).toEqual([]);
  },
  TIMEOUT_MS,
);

test(
  "a resume that fails after it is ready clears the setup flag of a dead start",
  async () => {
    const f = await fixture("closed");
    await f.t.run((ctx) =>
      ctx.db.patch(f.sessionId, { sandboxSetupPending: true }),
    );
    await f.pressStart();
    vercel.duringPrepare = async () => {
      await f.earlyReady(1);
    };
    await f.t.action(internal.sandbox.startSessionSandbox, f.start(1));
    const session = await f.session();
    expect(session?.status).toBe("active");
    expect(session?.sandboxSetupPending).toBeUndefined();
    expect(await f.warnings()).toHaveLength(1);
  },
  TIMEOUT_MS,
);

test(
  "a start that dies after it is ready does not hold back the session for ever",
  async () => {
    const f = await fixture("closed");
    await f.pressStart();
    await f.t.mutation(internal.sessions.sandboxReady, {
      sessionId: f.sessionId,
      startAttempt: 1,
      sandboxId: "sbx_1",
      branchName: "eva/session-1",
      isNew: false,
      markSetupPending: true,
      markServicesPending: true,
    });
    const expiry = await f.t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect()).find(
        (job) => job.name.includes("expireStuckStart"),
      ),
    );
    expect(expiry?.args[0]).toMatchObject({ startAttempt: 1 });
    await f.t.mutation(internal.sessions.expireStuckStart, { sessionId: f.sessionId, startAttempt: 1 });
    const session = await f.session();
    expect(session?.status).toBe("active");
    expect(session?.sandboxSetupPending).toBeUndefined();
    expect(session?.sandboxServicesPending).toBeUndefined();
  },
  TIMEOUT_MS,
);

test(
  "a start that runs again after it died keeps the sandbox it already opened",
  async () => {
    const f = await fixture("closed");
    await f.t.run((ctx) => ctx.db.patch(f.sessionId, { sandboxId: undefined }));
    await f.pressStart();
    await f.earlyReady(1);
    vercel.reachable = true;
    let created = 0;
    vercel.duringCreate = async () => {
      created += 1;
    };
    await f.t.action(internal.sandbox.startSessionSandbox, {
      ...f.start(1),
      existingSandboxId: undefined,
    });
    expect(created).toBe(0);
    expect(vercel.opened).toEqual(["sbx_1"]);
    expect((await f.session())?.sandboxId).toBe("sbx_1");
  },
  TIMEOUT_MS,
);

test(
  "the agent of a cloned chat waits until its branch is checked out",
  async () => {
    vi.spyOn(Async, "sleep").mockImplementation(async (ms) => {
      vi.advanceTimersByTime(ms);
    });
    const f = await fixture("closed");
    await f.t.run((ctx) => ctx.db.patch(f.sessionId, { sandboxId: undefined }));
    await f.pressStart();
    vercel.reachable = true;
    vercel.announces = true;
    let whileCloning: boolean | undefined;
    vercel.duringCreate = async () => {
      whileCloning = (await f.session())?.sandboxSetupPending;
    };
    await f.t.action(internal.sandbox.startSessionSandbox, {
      ...f.start(1),
      existingSandboxId: undefined,
    });
    expect(whileCloning).toBe(true);
    expect((await f.session())?.sandboxSetupPending).toBeUndefined();
  },
  TIMEOUT_MS,
);

test(
  "only the current start clears the setup flag",
  async () => {
    const f = await fixture("active");
    await f.t.run((ctx) =>
      ctx.db.patch(f.sessionId, {
        sandboxSetupPending: true,
        sandboxStartAttempt: 2,
      }),
    );
    const clear = (startAttempt: number) =>
      f.t.mutation(internal.sessions.clearSandboxSetupPending, {
        sessionId: f.sessionId,
        startAttempt,
      });
    await clear(1);
    expect((await f.session())?.sandboxSetupPending).toBe(true);
    await clear(2);
    expect((await f.session())?.sandboxSetupPending).toBeUndefined();
  },
  TIMEOUT_MS,
);

describe("cancelling an automation run while its VM is created", () => {
  const create = (f: Awaited<ReturnType<typeof fixture>>) =>
    f.t.action(internal.sandbox.createOrResumeSandbox, {
      installationId: 1,
      repoOwner: "vvedantb",
      repoName: "eva",
      repoId: f.repoId,
      ephemeral: true,
      automationRunId: f.runId,
    });
  const cancel = (f: Awaited<ReturnType<typeof fixture>>) =>
    f.t
      .withIdentity({ subject: CLERK_ID })
      .mutation(api.automations.cancelRun, { runId: f.runId });

  test(
    "before the VM exists: the create deletes it",
    async () => {
      const f = await fixture("closed");
      vercel.duringCreate = async () => {
        await cancel(f);
      };
      await create(f).catch(() => null);
      expect(vercel.deleted).toEqual(["sbx_job"]);
    },
    TIMEOUT_MS,
  );

  test(
    "while the VM is prepared: the cancel deletes it",
    async () => {
      const f = await fixture("closed");
      await create(f);
      await cancel(f);
      const jobs = await f.t.run((ctx) =>
        ctx.db.system.query("_scheduled_functions").collect(),
      );
      expect(jobs.map((job) => ({ name: job.name, args: job.args[0] }))).toContainEqual({
        name: "sandbox:deleteSandbox",
        args: { sandboxId: "sbx_job", repoId: f.repoId },
      });
    },
    TIMEOUT_MS,
  );
});

test(
  "a sandbox prepared for a first turn ends with its services settled",
  async () => {
    vi.spyOn(Async, "sleep").mockImplementation(async (ms) => {
      vi.advanceTimersByTime(ms);
    });
    const f = await fixture("active");
    vercel.reachable = true;
    vercel.resumes = true;
    const { startAttempt: _, ...args } = f.start(0);
    const startedAt = Date.now();
    await f.t.action(internal.sandbox.prepareSessionSandbox, args);
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(3000);
    const session = await f.session();
    expect(session?.status).toBe("active");
    expect(session?.sandboxServicesPending).toBeUndefined();
  },
  TIMEOUT_MS,
);
