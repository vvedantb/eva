import { expect, test } from "bun:test";
import type {
  SandboxClient,
  SandboxProviderKind,
  SandboxSnapshotListing,
} from "../convex/_sandbox/provider";
import { ComputerSandboxClient } from "../convex/_sandbox/computerProvider";
import { RoutingSandboxClient } from "../convex/_sandbox/routingClient";
import { isSandboxGoneError } from "../convex/_sandbox_runtime/sandboxErrors";

function provider(
  kind: SandboxProviderKind,
  snapshots: string[] | Error,
): SandboxClient {
  const unused = async () => {
    throw new Error(`${kind} was asked`);
  };
  async function* none() {}
  return {
    kind,
    accountKey: kind,
    create: unused,
    get: unused,
    getSnapshot: unused,
    deleteSnapshot: unused,
    deleteReadySnapshot: unused,
    list: none,
    auditPolicies: none,
    async *listSnapshots(): AsyncGenerator<SandboxSnapshotListing> {
      if (snapshots instanceof Error) throw snapshots;
      for (const id of snapshots) yield { id, status: "ready", lastUsedAt: 0 };
    },
  };
}

test("a listing fails when one provider cannot be read, so no sweep trusts half a list", async () => {
  const client = new RoutingSandboxClient("agent37", [
    provider("agent37", ["agent37_a"]),
    provider("vercel", new Error("outage")),
  ]);
  const read = async () => {
    for await (const _row of client.listSnapshots());
  };
  await expect(read()).rejects.toThrow("outage");
});

test("an existing sandbox goes to the provider in its id, whatever the app uses now", async () => {
  const both = new RoutingSandboxClient("vercel", [
    provider("vercel", []),
    provider("agent37", []),
    provider("boat", []),
  ]);
  await expect(both.get("agent37_x")).rejects.toThrow("agent37 was asked");
  await expect(both.get("boat_bx_x")).rejects.toThrow("boat was asked");
  await expect(both.get("sbx_x")).rejects.toThrow("vercel was asked");
  const noKey = new RoutingSandboxClient("vercel", [provider("vercel", [])]);
  await expect(noKey.get("agent37_x")).rejects.toThrow("AGENT37_API_KEY");
  await expect(noKey.get("boat_bx_x")).rejects.toThrow("BOAT_API_KEY");
});

test("with no cloud key a person's computer still works, and a sweep fails instead of reading an empty list", async () => {
  const unset = "VERCEL_TOKEN is not set";
  const client = new RoutingSandboxClient("vercel", [], provider("agent37", []), unset);
  await expect(client.get("computer_a_eva-1")).rejects.toThrow("agent37 was asked");
  await expect(client.get("sbx_x")).rejects.toThrow(unset);
  await expect(client.create({ envVars: {}, lifecycle: { autoStopMinutes: 1 } })).rejects.toThrow(unset);
  const read = async () => {
    for await (const _row of client.list());
  };
  await expect(read()).rejects.toThrow(unset);
  expect(() => client.accountKey).toThrow(unset);
});

test("a chat that worked in a person's own folder counts as gone, and nothing reaches that folder", async () => {
  const asked: string[] = [];
  const client = new ComputerSandboxClient({
    send: async (_computerId, { op }) => {
      asked.push(op);
      return { kind: "container", container: { running: true, labels: {}, vcpus: 4, memoryMb: 8192 } };
    },
  });
  await client.get("computer_a_eva-1");
  expect(asked).toEqual(["inspect"]);
  const old = "computer_a_eva-folder-1";
  const calls = [client.get(old), client.create({ forkFrom: old, envVars: {}, lifecycle: { autoStopMinutes: 1 } })];
  for (const call of calls) expect(isSandboxGoneError(await call.catch((error) => error))).toBe(true);
  expect(asked).toEqual(["inspect"]);
});
