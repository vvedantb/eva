import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { prepareGateway } from "../convex/_sandbox/credentialGateway";
import { SANDBOX_TAG } from "../convex/_sandbox/tags";
import { SANDBOX_REGION } from "../convex/_sandbox/vercelRegion";

interface ForkOpts {
  networkPolicy?: object;
  region?: string;
  mounts?: object;
}

const sdk = (() => {
  const state: {
    sourceSnapshotId: string | undefined;
    sourceLookupFails: boolean;
    snapshotRegions: Map<string, string[]>;
    forkOpts: ForkOpts[];
  } = {
    sourceSnapshotId: undefined,
    sourceLookupFails: false,
    snapshotRegions: new Map(),
    forkOpts: [],
  };
  return state;
})();

const originalSdk = { ...(await import("@vercel/sandbox")) };
afterAll(() => {
  mock.module("@vercel/sandbox", () => originalSdk);
});

mock.module("@vercel/sandbox", () => ({
  Sandbox: {
    get: async () => {
      if (sdk.sourceLookupFails) throw new Error("404");
      return { currentSnapshotId: sdk.sourceSnapshotId };
    },
    fork: async (opts: ForkOpts) => {
      sdk.forkOpts.push(opts);
      throw new Error("fork stubbed " + JSON.stringify(opts.networkPolicy));
    },
  },
  Snapshot: {
    get: async ({ snapshotId }: { snapshotId: string }) => ({
      regions: sdk.snapshotRegions.get(snapshotId) ?? [],
    }),
  },
  Drive: class Drive {
    static async getOrCreate() {
      return new Drive();
    }
    snapshot() {
      return {};
    }
  },
}));

const { createVercelClient } = await import(
  "../convex/_sandbox/vercelProvider"
);

const forkOnce = async () => {
  const client = createVercelClient(
    { token: "t", teamId: "team", projectId: "prj" },
    8,
  );
  await expect(
    client.create({
      forkFrom: "source-sbx",
      envVars: {},
      lifecycle: { autoStopMinutes: 30 },
      mounts: [{ volumeName: "cache", path: "/cache", mode: "read-write" }],
    }),
  ).rejects.toThrow(/fork stubbed/);
  return sdk.forkOpts[0];
};

beforeEach(() => {
  sdk.sourceSnapshotId = undefined;
  sdk.sourceLookupFails = false;
  sdk.snapshotRegions.clear();
  sdk.forkOpts.length = 0;
});

describe("VercelSandboxClient.create with forkFrom", () => {
  test("a fork sends the key only to the firewall and redacts provider failures", async () => {
    const { gateway, sandboxEnvVars } = prepareGateway("repo", {
      OPENAI_API_KEY: "synthetic-key",
    });
    const client = createVercelClient(
      { token: "t", teamId: "team", projectId: "prj" },
      8,
      gateway,
    );
    await expect(
      client.create({
        forkFrom: "source-sbx",
        envVars: sandboxEnvVars,
        lifecycle: {
          autoStopMinutes: 30,
          labels: { [SANDBOX_TAG.repoId]: "repo" },
        },
      }),
    ).rejects.toThrow(/provider request failed with credential gateway enabled$/);
    const { networkPolicy, ...rest } = sdk.forkOpts[0];
    expect(JSON.stringify(networkPolicy)).toContain("Bearer synthetic-key");
    expect(JSON.stringify(rest)).not.toContain("synthetic-key");
  });

  test("a fork of an old cdg1 sandbox runs in cdg1, without iad1 Drives", async () => {
    sdk.sourceSnapshotId = "snap-old";
    sdk.snapshotRegions.set("snap-old", ["cdg1"]);
    const opts = await forkOnce();
    expect(opts?.region).toBe("cdg1");
    expect(opts?.mounts).toBeUndefined();
  });

  test("a fork of a current sandbox stays in the default region, with Drives", async () => {
    sdk.sourceSnapshotId = "snap-new";
    sdk.snapshotRegions.set("snap-new", [SANDBOX_REGION]);
    const opts = await forkOnce();
    expect(opts?.region).toBe(SANDBOX_REGION);
    expect(opts?.mounts).toHaveProperty("/cache");
  });

  test("a failed source lookup falls back to the default region", async () => {
    sdk.sourceLookupFails = true;
    expect((await forkOnce())?.region).toBe(SANDBOX_REGION);
  });
});
