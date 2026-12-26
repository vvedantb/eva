import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import * as EnvVarResolver from "../convex/envVarResolver";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";
import { insertStandaloneSession } from "./_helpers/sessions";

const CLERK_ID = "clerk|ada";
const DEPLOYMENT = "eva-test-1";
const DAY_MS = 24 * 60 * 60 * 1000;

interface FakeSandbox {
  name: string;
  status?: string;
  tags?: Record<string, string>;
  currentSnapshotId?: string;
  persistent?: boolean;
  snapshotExpiration?: number;
  keepLastSnapshots?: { count: number; deleteEvicted: boolean };
}

interface FakeSnapshot {
  id: string;
  status: string;
  createdAt: number;
  lastUsedAt?: number;
}

const vercel = {
  sandboxes: new Array<FakeSandbox>(),
  snapshots: new Array<FakeSnapshot>(),
  undeletable: new Set<string>(),
  deletedSnapshots: new Array<string>(),
  deletedSandboxes: new Array<string>(),
  listedWith: new Array<object>(),
  commands: new Array<string>(),
};

const liveSandbox = (row: FakeSandbox) => ({
  ...row,
  setAutoResume: () => undefined,
  runCommand: async ({ args }: { args: string[] }) => {
    const script = args.join(" ");
    vercel.commands.push(script);
    const output = script.includes("tmux has-session")
      ? "existing\n"
      : script.includes("tmux capture-pane")
        ? "$ pnpm dev"
        : "";
    return { exitCode: 0, output: async () => output };
  },
  openInteractive: async () => ({
    url: "wss://pty.example.com/attach?x=1",
    token: "pty-token",
  }),
  delete: async () => {
    vercel.deletedSandboxes.push(row.name);
  },
});

mock.module("@vercel/sandbox", () => ({
  Drive: class Drive {},
  Sandbox: {
    list: async (creds: object) => {
      vercel.listedWith.push(creds);
      return vercel.sandboxes;
    },
    get: async ({ name }: { name: string }) => {
      const row = vercel.sandboxes.find((sandbox) => sandbox.name === name);
      if (!row) throw new Error("Status code 404 is not ok");
      return liveSandbox(row);
    },
  },
  Snapshot: {
    list: async ({ name }: { name?: string }) =>
      name === undefined ? vercel.snapshots : [],
    get: async ({ snapshotId }: { snapshotId: string }) => {
      const row = vercel.snapshots.find((snap) => snap.id === snapshotId);
      if (!row) throw new Error("Status code 404 is not ok");
      return {
        snapshotId,
        status: row.status,
        delete: async () => {
          if (vercel.undeletable.has(snapshotId)) throw new Error("busy");
          vercel.deletedSnapshots.push(snapshotId);
        },
      };
    },
  },
}));

const credentials = {
  newOn: "vercel",
  computers: null,
  available: [
    { kind: "vercel", token: "t", teamId: "team", projectId: "project" },
  ],
  vcpus: 8,
} as const;
const realResolver = { ...EnvVarResolver };
mock.module("../convex/envVarResolver", () => ({
  ...realResolver,
  resolveSandboxCredentialsOnly: async () => credentials,
  resolveSandboxCredentials: async () => ({ credentials, sandboxEnvVars: {} }),
}));

beforeEach(() => {
  stubEnv("CONVEX_CLOUD_URL", `https://${DEPLOYMENT}.convex.cloud`);
  vercel.sandboxes = [];
  vercel.snapshots = [];
  vercel.undeletable = new Set();
  vercel.deletedSnapshots = [];
  vercel.deletedSandboxes = [];
  vercel.listedWith = [];
  vercel.commands = [];
});
afterEach(unstubAllEnvs);

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
      seededSnapshotName: "snap_seeded",
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Fix the login bug",
      status: "active",
      sandboxId: "sbx_owned",
      branchName: "eva/session-1",
    });
    return { repoId, sessionId };
  });
  return { t, ...ids };
}

const seedPrepTags = (repoId: Id<"githubRepos">) => ({
  "eva.purpose": "snapshot-seed-prep",
  "eva.repoId": repoId,
});

describe("orphan snapshot purge", () => {
  test("deletes only idle, finished snapshots that nothing refers to", async () => {
    const { t, repoId } = await fixture();
    const now = Date.now();
    const old = now - 30 * DAY_MS;
    vercel.sandboxes = [
      { name: "sbx_owned", currentSnapshotId: "snap_owned" },
      {
        name: "sbx_foreign",
        currentSnapshotId: "snap_foreign",
        tags: { "eva.deployment": "another-deployment" },
      },
      { name: "sbx_ghost", currentSnapshotId: "snap_ghost" },
    ];
    vercel.snapshots = [
      { id: "snap_seeded", status: "created", createdAt: old },
      { id: "snap_owned", status: "created", createdAt: old },
      { id: "snap_foreign", status: "created", createdAt: old },
      { id: "snap_ghost", status: "created", createdAt: old },
      { id: "snap_new", status: "created", createdAt: now },
      { id: "snap_used", status: "created", createdAt: old, lastUsedAt: now },
      { id: "snap_tombstone", status: "deleted", createdAt: old },
      { id: "snap_busy", status: "created", createdAt: old },
    ];
    vercel.undeletable.add("snap_busy");

    const result = await t.action(
      internal.snapshotActions.purgeUnreferencedVercelSnapshots,
      { repoId, minIdleMs: 7 * DAY_MS },
    );

    expect(vercel.deletedSnapshots).toEqual(["snap_ghost"]);
    expect(result).toEqual({
      protectedCount: 3,
      liveSandboxCount: 3,
      evaSandboxCount: 1,
      deletedCount: 1,
      skippedCount: 6,
    });
    expect(vercel.listedWith).toEqual([
      { token: "t", teamId: "team", projectId: "project" },
    ]);
  });

  test("visits an account once when several repos share it", async () => {
    const { t } = await fixture();
    await t.run((ctx) =>
      ctx.db.insert("githubRepos", {
        owner: "vvedantb",
        name: "other",
        installationId: 1,
      }),
    );
    const first = await t.action(
      internal.snapshotActions.purgeUnreferencedVercelSnapshotsAll,
      {},
    );
    expect(first).toMatchObject({ projects: 1, done: false });
    const second = await t.action(
      internal.snapshotActions.purgeUnreferencedVercelSnapshotsAll,
      { repoIndex: 1, projects: 1, projectsSeen: ["team:project"] },
    );
    expect(second).toMatchObject({ projects: 1, done: true });
    expect(vercel.listedWith).toHaveLength(1);
  });
});

test("the seed sweep deletes only this repo's leaked seed sandboxes", async () => {
  const { t, repoId } = await fixture();
  const other = await t.run((ctx) =>
    ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "other",
      installationId: 1,
    }),
  );
  vercel.sandboxes = [
    { name: "sbx_seed", tags: seedPrepTags(repoId) },
    { name: "sbx_other_seed", tags: seedPrepTags(other) },
    { name: "sbx_owned", tags: { "eva.repoId": repoId } },
    { name: "sbx_untagged" },
  ];
  await t.action(internal.snapshotActions.stopAllRepoSandboxes, {
    seedableRepoIds: [repoId],
  });
  expect(vercel.deletedSandboxes).toEqual(["sbx_seed"]);
});

describe("sandbox policy audit", () => {
  const compliant: FakeSandbox = {
    name: "sbx_ok",
    tags: { "eva.deployment": DEPLOYMENT },
    persistent: true,
    snapshotExpiration: 0,
    keepLastSnapshots: { count: 1, deleteEvicted: true },
  };
  const audit = async (sandboxes: FakeSandbox[]) => {
    const { t } = await fixture();
    vercel.sandboxes = sandboxes;
    return t.action(internal.snapshotActions.auditSandboxSecurity, {});
  };

  test("passes compliant sandboxes and ignores other deployments", async () => {
    expect(
      await audit([
        compliant,
        {
          name: "sbx_ephemeral",
          tags: { "eva.deployment": DEPLOYMENT },
          persistent: false,
          snapshotExpiration: DAY_MS,
        },
        {
          name: "sbx_foreign",
          tags: { "eva.deployment": "another-deployment" },
          persistent: true,
          snapshotExpiration: DAY_MS,
        },
      ]),
    ).toBeNull();
  });

  test("fails when a sandbox keeps more snapshots than it may", async () => {
    await expect(
      audit([
        {
          ...compliant,
          keepLastSnapshots: { count: 5, deleteEvicted: true },
        },
      ]),
    ).rejects.toThrow("Sandbox policy audit failed");
  });
});

test("the terminal attaches to the shared tmux session", async () => {
  const { t, sessionId } = await fixture();
  vercel.sandboxes = [{ name: "sbx_owned", status: "running" }];
  const connected = await t
    .withIdentity({ subject: CLERK_ID })
    .action(api.pty.connectPty, {
      owner: { kind: "session", sessionId },
      cols: 80,
      rows: 24,
    });
  expect(connected).toEqual({
    wsUrl: "wss://pty.example.com/attach?x=1&token=pty-token",
    ptySessionId: connected.sharedPtySessionName,
    sharedPtySessionName: connected.sharedPtySessionName,
    isNewPty: false,
    ptyProtocol: "vercel",
    ptyAuthToken: "pty-token",
    initialOutput: "$ pnpm dev",
  });
  expect(
    vercel.commands.some((command) =>
      command.includes(`tmux has-session -t ${connected.ptySessionId}`),
    ),
  ).toBe(true);
});
